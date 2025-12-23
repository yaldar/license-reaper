import { runReaper } from './reaper';

export const scheduledTrigger = async (event) => {
    await runReaper();
}

export const runReaperManual = async () => {
    await runReaper();
}
