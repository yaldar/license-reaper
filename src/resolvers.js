import Resolver from '@forge/resolver';
import { storage } from '@forge/api';
import { runReaper, getCandidates, notifyUser } from './reaper';


const resolver = new Resolver();

resolver.define('getSavings', async () => {
    console.log('Resolver: getSavings called');
    const val = await storage.get('reaper-total-savings');
    return val || 0;
});

resolver.define('getWhitelist', async () => {
    console.log('Resolver: getWhitelist called');
    const val = await storage.get('reaper-whitelist');
    return val || [];
});

resolver.define('addToWhitelist', async ({ payload }) => {
    const { accountId } = payload;
    console.log(`Resolver: addToWhitelist called for ${accountId}`);
    const currentList = (await storage.get('reaper-whitelist')) || [];
    if (!currentList.includes(accountId)) {
        const newList = [...currentList, accountId];
        await storage.set('reaper-whitelist', newList);
        return newList;
    }
    return currentList;
});

resolver.define('removeFromWhitelist', async ({ payload }) => {
    const { accountId } = payload;
    console.log(`Resolver: removeFromWhitelist called for ${accountId}`);
    const currentList = (await storage.get('reaper-whitelist')) || [];
    const newList = currentList.filter(id => id !== accountId);
    await storage.set('reaper-whitelist', newList);
    return newList;
});

resolver.define('runReaperManual', async () => {
    console.log('Resolver: runReaperManual called');
    await runReaper(true);
    return true;
});

resolver.define('getCandidates', async () => {
    console.log('Resolver: getCandidates called');
    return await getCandidates(true);
});

resolver.define('notifyUser', async ({ payload }) => {
    const { accountId } = payload;
    console.log(`Resolver: notifyUser called for ${accountId}`);
    return await notifyUser(accountId);
});


export const handler = resolver.getDefinitions();
