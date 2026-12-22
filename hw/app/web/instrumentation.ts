export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.DISPATCHER_ENABLED !== '0') {
    const { ensureReady } = await import('./app/api/_lib/db');
    await ensureReady();
    const { startDispatcher } = await import('./dispatcher/index.ts');
    startDispatcher();
  }
}
