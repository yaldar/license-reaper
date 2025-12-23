import Resolver from '@forge/resolver';
import { storage } from '@forge/api';
import { runReaper } from './reaper';

const resolver = new Resolver();

resolver.define('getSavings', async () => {
    const val = await storage.get('reaper-total-savings');
    return val || 0;
});

resolver.define('getWhitelist', async () => {
    const val = await storage.get('reaper-whitelist');
    return val || [];
});

resolver.define('addToWhitelist', async ({ payload }) => {
    const { accountId } = payload;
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
    const currentList = (await storage.get('reaper-whitelist')) || [];
    const newList = currentList.filter(id => id !== accountId);
    await storage.set('reaper-whitelist', newList);
    return newList;
});

resolver.define('runReaperManual', async () => {
    await runReaper();
    return true;
});

export const handler = resolver.getDefinitions();
