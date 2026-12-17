import { existsSync } from 'node:fs';
import { constants as osConstants } from 'node:os';
import { createInterface } from 'node:readline';
import cloudflared from 'cloudflared';

async function main() {
  const port = process.env.PORT ?? '3000';
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535.');
  }

  const origin = `http://127.0.0.1:${Number(port)}`;
  console.error(`Opening a public tunnel to ${origin}. Use only with a local sandbox backend; all its routes are exposed.`);

  const { bin, install, tunnel } = cloudflared;
  if (bin === cloudflared.DEFAULT_CLOUDFLARED_BIN && !existsSync(bin)) {
    await install(bin);
  }

  // The options-object overload adds `run`, which is for named tunnels.
  const session = tunnel(['tunnel', '--url', origin, '--no-autoupdate']);
  const child = session.process;
  let stopping = false;
  let announced = false;
  let failed = false;

  const lines = createInterface({ input: child.stderr });
  lines.on('line', (line) => {
    if (announced || stopping) return;
    const url = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s|$)/i)?.[0];
    if (!url) return;
    announced = true;
    console.log(`Webhook URL: ${url}/api/v1/payments/events`);
  });

  function stop(signal) {
    if (stopping) return;
    stopping = true;
    child.kill(signal);
  }
  const onInterrupt = () => stop('SIGINT');
  const onTerminate = () => stop('SIGTERM');
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onTerminate);

  session.on('error', (error) => {
    failed = true;
    console.error(`Tunnel process failed${error.code ? ` (${error.code})` : ''}.`);
  });
  child.once('close', (code, signal) => {
    process.off('SIGINT', onInterrupt);
    process.off('SIGTERM', onTerminate);
    lines.close();
    if (!announced && !stopping && !failed) console.error('Tunnel exited before reporting a public URL.');
    const signalStatus = signal ? 128 + osConstants.signals[signal] : 0;
    process.exitCode = stopping ? 0 : failed ? 1 : (code ?? signalStatus) || Number(!announced);
  });
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
