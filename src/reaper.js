import api, { route, storage } from '@forge/api';

const GROUP_NAME = 'jira-software-users';
const INACTIVE_THRESHOLD_DAYS = 30;
const WARNING_DAYS = 3; // Warn 3 days before removal

export async function getCandidates() {
    const whitelist = await getWhitelist();
    const candidateData = await findInactiveUsers();

    // Filter out whitelisted users
    return candidateData.filter(c => !whitelist.includes(c.user.accountId));
}

export async function runReaper() {
    const jira = api.asApp();
    console.log('Reaper: Starting execution (asApp)...');

    try {
        // Dynamic Group Discovery
        let targetGroup = await discoverTargetGroup(jira);

        console.log('Reaper: Fetching candidates...');
        const candidates = await getCandidates(); // Returns objects { user, status: 'warn'|'delete' }
        console.log(`Reaper: Found ${candidates.length} total candidates.`);

        let removedCount = 0;
        let warnedCount = 0;

        for (const candidate of candidates) {
            const { user, status } = candidate;

            if (status === 'warn') {
                console.log(`Reaper: WARNING user ${user.displayName} (${user.accountId})...`);
                const notified = await notifyUser(user, INACTIVE_THRESHOLD_DAYS);
                if (notified) warnedCount++;
            } else if (status === 'delete') {
                console.log(`Reaper: DELETING user ${user.displayName} (${user.accountId})...`);
                const success = await removeUserFromGroup(user.accountId, targetGroup, jira);
                if (success) {
                    removedCount++;
                    console.log(`Reaper: SUCCESS - Removed ${user.displayName}`);
                    // Clear warning flag if exists
                    await storage.delete(`reaper-warned-${user.accountId}`);
                } else {
                    console.log(`Reaper: FAILED - Could not remove ${user.displayName}`);
                }
            }
        }

        await saveStats(removedCount);
        console.log(`Reaper: Finished. Removed: ${removedCount}, Warned: ${warnedCount}`);
    } catch (error) {
        console.error('Reaper: CRITICAL ERROR:', error);
    }
}

async function discoverTargetGroup(jira) {
    let targetGroup = GROUP_NAME;
    console.log(`Reaper: Discovering groups (default: ${targetGroup})...`);
    try {
        const groupsResp = await jira.requestJira(route`/rest/api/3/groups/picker`);
        const groupsData = await groupsResp.json();
        if (groupsData && Array.isArray(groupsData.groups)) {
            const groupNames = groupsData.groups.map(g => g.name);
            let discovered = groupNames.find(name => name.toLowerCase().includes('jira-software-users'));
            if (!discovered) {
                discovered = groupNames.find(name => name.toLowerCase().includes('jira-users'));
            }
            if (discovered) {
                targetGroup = discovered;
                console.log(`Reaper: Dynamically selected group: ${targetGroup}`);
            }
        }
    } catch (error) {
        console.warn('Reaper: Group discovery failed, using default.', error);
    }
    return targetGroup;
}

async function getWhitelist() {
    const list = await storage.get('reaper-whitelist');
    return list || [];
}

async function findInactiveUsers() {
    const jira = api.asApp();
    const response = await jira.requestJira(route`/rest/api/3/users/search?maxResults=1000&includeInactive=false`);

    if (!response.ok) {
        throw new Error(`Failed to search users: ${response.status} ${await response.text()}`);
    }

    const users = await response.json();
    const now = new Date();

    const humans = users.filter(user => user.accountType === 'atlassian');
    const results = [];

    for (const user of humans) {
        if (!user.active) continue;

        let diffDays = 0;
        if (user.lastActive) {
            const lastActiveDate = new Date(user.lastActive);
            diffDays = Math.ceil(Math.abs(now - lastActiveDate) / (1000 * 60 * 60 * 24));
        } else {
            // If never active or null, treat as ancient (unless threshold is 0 for testing)
            if (INACTIVE_THRESHOLD_DAYS === 0) diffDays = 999;
            else continue; // Skip active check safely? Or treat as infinite? 
            // Let's assume safely: if no lastActive, maybe new user? 
            // For safety, let's strict check:
            // If lastActive is null, it typically means they have never logged in.
            // We can treat them as safe or strictly delete. 
            // Let's play safe and ignore unless we are sure.
        }

        if (diffDays > INACTIVE_THRESHOLD_DAYS) {
            results.push({ user, status: 'delete' });
        } else if (diffDays > (INACTIVE_THRESHOLD_DAYS - WARNING_DAYS)) {
            // Check if already warned recently (e.g. in last 5 days)
            const lastWarned = await storage.get(`reaper-warned-${user.accountId}`);
            if (!lastWarned) {
                results.push({ user, status: 'warn' });
            }
        }
    }
    return results;
}

async function removeUserFromGroup(accountId, groupName, jira) {
    // Try primary group
    let success = await tryRemove(accountId, groupName, jira);
    if (success) return true;

    // Fallback: search user's groups
    console.log(`Reaper: Failed deactivating from '${groupName}'. Searching user's groups...`);
    const userGroupsResp = await jira.requestJira(route`/rest/api/3/user/groups?accountId=${accountId}`);
    const userGroups = await userGroupsResp.json();

    if (Array.isArray(userGroups)) {
        const discoveredGroup = userGroups.find(g =>
            g.name.toLowerCase().includes('jira-software-users') ||
            g.name.toLowerCase().includes('jira-users')
        );
        if (discoveredGroup && discoveredGroup.name !== groupName) {
            console.log(`Reaper: Found alternative group: ${discoveredGroup.name}. Retrying...`);
            return await tryRemove(accountId, discoveredGroup.name, jira);
        }
    }
    return false;
}

async function tryRemove(accountId, groupName, jira) {
    const response = await jira.requestJira(route`/rest/api/3/group/user?groupname=${groupName}&accountId=${accountId}`, {
        method: 'DELETE'
    });
    return response.ok;
}

export async function notifyUser(user, threshold) {
    const jira = api.asApp();

    try {
        // 1. Find a project to create the dummy issue in
        const projectResp = await jira.requestJira(route`/rest/api/3/project/search?maxResults=1`);
        const projects = await projectResp.json();

        if (!projects.values || projects.values.length === 0) {
            console.warn('Reaper: No projects found to create notification issue.');
            return false;
        }

        const projectKey = projects.values[0].key;
        const projectId = projects.values[0].id;

        // 2. Get Issue Meta to find a valid Issue Type
        const metaResp = await jira.requestJira(route`/rest/api/3/issue/createmeta?projectKeys=${projectKey}`);
        const meta = await metaResp.json();

        if (!meta.projects || meta.projects.length === 0 || !meta.projects[0].issuetypes) {
            console.warn('Reaper: Could not fetch create meta for project.');
            return false;
        }

        // Pick the first available issue type (e.g., Task, Story)
        const issueTypeId = meta.projects[0].issuetypes[0].id;

        // 3. Create the Issue
        const createBody = {
            fields: {
                project: { id: projectId },
                issuetype: { id: issueTypeId },
                summary: `License Reaper Notification for ${user.displayName}`,
                description: {
                    version: 1,
                    type: 'doc',
                    content: [
                        {
                            type: 'paragraph',
                            content: [
                                { type: 'text', text: 'Notification placeholder.' }
                            ]
                        }
                    ]
                }
            }
        };

        const createResp = await jira.requestJira(route`/rest/api/3/issue`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(createBody)
        });

        if (!createResp.ok) {
            console.warn(`Reaper: Failed to create notification issue: ${createResp.status}`);
            return false;
        }

        const issueData = await createResp.json();
        const issueKey = issueData.key;
        console.log(`Reaper: Created temp issue ${issueKey} for notification.`);

        // 4. Add Comment Mentioning User
        // This triggers the email
        const commentBody = {
            body: {
                version: 1,
                type: 'doc',
                content: [
                    {
                        type: 'paragraph',
                        content: [
                            { type: 'text', text: 'Hello ' },
                            { type: 'mention', attrs: { id: user.accountId } },
                            { type: 'text', text: `, you have been inactive for nearly ${threshold} days. YOU WILL BE REMOVED FROM JIRA SOON unless you log in immediately.` }
                        ]
                    }
                ]
            }
        };

        await jira.requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(commentBody)
        });

        console.log(`Reaper: Notification sent to ${user.displayName}.`);

        // 5. Delete the Issue
        await jira.requestJira(route`/rest/api/3/issue/${issueKey}`, { method: 'DELETE' });
        console.log(`Reaper: Cleanup - Deleted temp issue ${issueKey}.`);

        // 6. Mark as warned
        await storage.set(`reaper-warned-${user.accountId}`, new Date().toISOString());

        return true;

    } catch (e) {
        console.error('Reaper: Error sending notification:', e);
        return false;
    }
}


async function saveStats(removedCount) {
    const today = new Date().toISOString().split('T')[0];
    const currentTotal = (await storage.get('reaper-total-savings')) || 0;
    const SAVINGS_PER_USER = 10;

    await storage.set('reaper-total-savings', currentTotal + (removedCount * SAVINGS_PER_USER));
    await storage.set(`reaper-stats-${today}`, removedCount);
}
