import api, { route, storage } from '@forge/api';

const GROUP_NAME = 'jira-software-users';
const INACTIVE_THRESHOLD_DAYS = 0;

export async function runReaper() {
    console.log('Reaper started...');

    try {
        const whitelist = await getWhitelist();
        const inactiveUsers = await findInactiveUsers();

        // Filter out whitelisted users
        const usersToRemove = inactiveUsers.filter(user => !whitelist.includes(user.accountId));
        console.log(`Found ${inactiveUsers.length} inactive users. ${usersToRemove.length} explicitly targeted for removal (others whitelisted).`);

        let removedCount = 0;
        for (const user of usersToRemove) {
            const success = await removeUserFromGroup(user.accountId);
            if (success) {
                removedCount++;
                console.log(`Removed user ${user.displayName} (${user.accountId})`);
            }
        }

        // Save stats for dashboard
        await saveStats(removedCount);

        console.log(`Reaper finished. Total removed: ${removedCount}`);
    } catch (error) {
        console.error('Error running reaper:', error);
    }
}

async function getWhitelist() {
    const list = await storage.get('reaper-whitelist');
    return list || [];
}

async function findInactiveUsers() {
    // Note: For production, this should handle pagination (startAt, maxResults)
    // Requesting expand=applicationRoles,groups might differ by instance, 
    // but standard search returns 'active' boolean. We need 'lastActive'.
    // Unfortunately, standard search API doesn't always return detailed login info easily without admin scope.
    // Using generic search for users. 

    const response = await api.asApp().requestJira(route`/rest/api/3/users/search?maxResults=1000&includeInactive=false`);
    if (!response.ok) {
        throw new Error(`Failed to search users: ${response.status} ${await response.text()}`);
    }

    const users = await response.json();
    const now = new Date();
    console.log(`Fetched ${users.length} users total.`);

    return users.filter(user => {
        // Detailed debug log for the first few users to see what fields we have
        console.log(`Checking user: ${user.displayName} (active: ${user.active})`);

        if (!user.active) {
            console.log(`Skipping ${user.displayName}: not active.`);
            return false;
        }

        // Log if lastActive is missing
        if (!user.lastActive) {
            console.log(`Skipping ${user.displayName}: lastActive field missing from API response.`);
            // For testing since threshold is 0, let's treat missing as "never logged in" which makes them a candidate
            if (INACTIVE_THRESHOLD_DAYS === 0) {
                console.log(`Inactivity threshold is 0, so treating missing lastActive as candidate for removal.`);
                return true;
            }
            return false;
        }

        const lastActiveDate = new Date(user.lastActive);
        const diffTime = Math.abs(now - lastActiveDate);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        console.log(`User ${user.displayName} was last active ${diffDays} days ago.`);
        return diffDays > INACTIVE_THRESHOLD_DAYS;
    });
}

async function removeUserFromGroup(accountId) {
    const response = await api.asApp().requestJira(route`/rest/api/3/group/user?groupname=${GROUP_NAME}&accountId=${accountId}`, {
        method: 'DELETE'
    });

    if (response.ok) return true;

    console.warn(`Failed to remove ${accountId}: ${response.status} ${await response.text()}`);
    return false;
}

async function saveStats(removedCount) {
    const today = new Date().toISOString().split('T')[0];
    // Simple storage: stats_2023-10-27 = 5
    // Also a total counter
    const currentTotal = (await storage.get('reaper-total-savings')) || 0;
    // Assuming a license cost $10/user/month roughly for estimates
    const SAVINGS_PER_USER = 10;

    await storage.set('reaper-total-savings', currentTotal + (removedCount * SAVINGS_PER_USER));
    await storage.set(`reaper-stats-${today}`, removedCount);
}
