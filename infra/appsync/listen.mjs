// Prints the real-time events for one signed-in user until Ctrl+C.
// Usage (from the repo root): $env:FUEL_ID_TOKEN = '<Firebase ID token>'; node infra/appsync/listen.mjs
// Optional env: FUEL_LISTEN_SECONDS (exit after that many seconds), APPSYNC_HTTP_HOST and
// APPSYNC_REALTIME_HOST (otherwise read from the fuel-events stack outputs, profile fuel).
// Prints no tokens. ID tokens expire after an hour; AppSync then closes the connection.

import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

function hosts() {
  if (process.env.APPSYNC_HTTP_HOST && process.env.APPSYNC_REALTIME_HOST) {
    return { httpHost: process.env.APPSYNC_HTTP_HOST, realtimeHost: process.env.APPSYNC_REALTIME_HOST };
  }
  const json = execFileSync('aws', [
    'cloudformation', 'describe-stacks', '--stack-name', 'fuel-events',
    '--profile', 'fuel', '--region', 'us-west-2', '--query', 'Stacks[0].Outputs', '--output', 'json',
  ], { encoding: 'utf8' });
  const outputs = Object.fromEntries(JSON.parse(json).map((o) => [o.OutputKey, o.OutputValue]));
  return { httpHost: outputs.HttpHost, realtimeHost: outputs.RealtimeHost };
}

function log(text) {
  console.log(`${new Date().toISOString()}  ${text}`);
}

function main() {
  const token = process.env.FUEL_ID_TOKEN;
  if (!token) {
    throw new Error('Set FUEL_ID_TOKEN to a signed-in user\'s Firebase ID token.');
  }
  const uid = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).sub;
  const { httpHost, realtimeHost } = hosts();
  const channel = `/fuel/users/${uid}/*`;
  const authorization = { host: httpHost, Authorization: token };
  const header = Buffer.from(JSON.stringify(authorization)).toString('base64url');
  const ws = new WebSocket(`wss://${realtimeHost}/event/realtime`, ['aws-appsync-event-ws', `header-${header}`]);
  const subscriptionId = randomUUID();
  let watchdog;
  let timeoutMs = 300000;

  const stop = (code) => {
    clearTimeout(watchdog);
    ws.close();
    process.exitCode = code;
  };
  const resetWatchdog = () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => {
      log('no keep-alive in time; closing');
      stop(1);
    }, timeoutMs);
  };

  ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'connection_init' })));
  ws.addEventListener('message', (e) => {
    const message = JSON.parse(String(e.data));
    switch (message.type) {
      case 'connection_ack':
        timeoutMs = message.connectionTimeoutMs ?? timeoutMs;
        resetWatchdog();
        ws.send(JSON.stringify({ type: 'subscribe', id: subscriptionId, channel, authorization }));
        break;
      case 'ka':
        resetWatchdog();
        break;
      case 'subscribe_success':
        log(`listening on ${channel}`);
        break;
      case 'data': {
        resetWatchdog();
        const event = typeof message.event === 'string' ? JSON.parse(message.event) : message.event;
        log(JSON.stringify(event));
        break;
      }
      default:
        log(`${message.type}${message.errors ? ` ${JSON.stringify(message.errors)}` : ''}`);
        if (['connection_error', 'subscribe_error', 'error'].includes(message.type)) {
          stop(1);
        }
    }
  });
  ws.addEventListener('close', (e) => {
    clearTimeout(watchdog);
    log(`closed (${e.code}${e.reason ? ` ${e.reason}` : ''})`);
  });
  ws.addEventListener('error', () => log('socket error'));

  process.on('SIGINT', () => stop(0));
  const seconds = Number(process.env.FUEL_LISTEN_SECONDS);
  if (seconds > 0) {
    setTimeout(() => stop(0), seconds * 1000);
  }
}

try {
  main();
} catch (error) {
  console.error(`ERROR  ${error.message}`);
  process.exitCode = 1;
}
