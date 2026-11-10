import { serve } from '@hono/node-server';
import { createApplication } from './runtime/node/composition-root.js';

const runtime = await createApplication();
const server = serve({
  fetch: runtime.app.fetch,
  hostname: runtime.settings.host,
  port: runtime.settings.port,
});

if (!['127.0.0.1', 'localhost', '::1'].includes(runtime.settings.host)) {
  console.warn(
    [
      'Binding beyond localhost; use HTTPS and a trusted deployment boundary before',
      'exposing private uploads.',
    ].join(' '),
  );
}
console.info(`Studywell listening at http://${runtime.settings.host}:${runtime.settings.port}`);

let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  server.close((error) => {
    if (error) {
      console.error('server shutdown failed', error.name);
      process.exitCode = 1;
    }
    void runtime.queue.whenIdle().then(() => runtime.repository.close());
  });
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
