// Background worker entry point (pg-boss jobs are registered here from S1.15 on).
const log = (msg: string) => console.log(JSON.stringify({ level: 'info', service: 'worker', msg }));

log('worker started');

const shutdown = () => {
  log('worker stopping');
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Keep the process alive until jobs exist.
setInterval(() => undefined, 60_000);
