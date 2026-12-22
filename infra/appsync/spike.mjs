// Phase 0 spike: checks the deployed fuel-events Event API end to end.
// Usage (from the repo root): node infra/appsync/spike.mjs
// Reads: stack outputs (aws CLI, profile fuel), the publisher key (API user-secrets),
// the Firebase web API key (web/.env.local). Optional env: FUEL_ID_TOKEN (a signed-in
// user's Firebase ID token), FUEL_REFERER, APPSYNC_HTTP_HOST, APPSYNC_REALTIME_HOST.
// Prints no tokens or secrets.

import { execFileSync } from 'node:child_process';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const results = [];

function record(name, pass, detail = '') {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

function stackOutputs() {
  if (process.env.APPSYNC_HTTP_HOST && process.env.APPSYNC_REALTIME_HOST) {
    return { HttpHost: process.env.APPSYNC_HTTP_HOST, RealtimeHost: process.env.APPSYNC_REALTIME_HOST };
  }
  const json = execFileSync('aws', [
    'cloudformation', 'describe-stacks', '--stack-name', 'fuel-events',
    '--profile', 'fuel', '--region', 'us-west-2', '--query', 'Stacks[0].Outputs', '--output', 'json',
  ], { encoding: 'utf8' });
  return Object.fromEntries(JSON.parse(json).map((o) => [o.OutputKey, o.OutputValue]));
}

function publisherKey() {
  const text = execFileSync('dotnet', [
    'user-secrets', 'list', '--project', join(repoRoot, 'api', 'src', 'FuelTracker.Api'),
  ], { encoding: 'utf8' });
  const value = (name) => {
    const line = text.split(/\r?\n/).find((l) => l.startsWith(`${name} = `));
    return line ? line.slice(name.length + 3).trim() : '';
  };
  const accessKeyId = value('AppSync:AccessKeyId');
  const secretAccessKey = value('AppSync:SecretAccessKey');
  if (!accessKeyId || !secretAccessKey) {
    throw new Error('AppSync:AccessKeyId / AppSync:SecretAccessKey are not in the API user-secrets.');
  }
  return { accessKeyId, secretAccessKey };
}

function firebaseApiKey() {
  const text = readFileSync(join(repoRoot, 'web', '.env.local'), 'utf8');
  const line = text.split(/\r?\n/).find((l) => l.startsWith('VITE_FIREBASE_API_KEY='));
  const key = line ? line.slice('VITE_FIREBASE_API_KEY='.length).trim() : '';
  if (!key) {
    throw new Error('VITE_FIREBASE_API_KEY is not in web/.env.local.');
  }
  return key;
}

async function anonymousUser(apiKey) {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', referer: process.env.FUEL_REFERER ?? 'http://localhost:5173/' },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(`Anonymous sign-up failed: ${response.status} ${body?.error?.message ?? ''}`);
  }
  return { uid: body.localId, token: body.idToken };
}

async function deleteUser(apiKey, token) {
  await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${apiKey}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', referer: process.env.FUEL_REFERER ?? 'http://localhost:5173/' },
    body: JSON.stringify({ idToken: token }),
  });
}

function uidFromToken(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).sub;
}

function sha256Hex(data) {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

function hmac(key, data) {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function signedHeaders(host, region, body, { accessKeyId, secretAccessKey }) {
  const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const date = amzDate.slice(0, 8);
  const scope = `${date}/${region}/appsync/aws4_request`;
  const canonical = [
    'POST', '/event', '',
    'content-type:application/json', `host:${host}`, `x-amz-date:${amzDate}`, '',
    'content-type;host;x-amz-date', sha256Hex(body),
  ].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, date), region), 'appsync'), 'aws4_request');
  const signature = createHmac('sha256', key).update(toSign, 'utf8').digest('hex');
  return {
    'content-type': 'application/json',
    'x-amz-date': amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=content-type;host;x-amz-date, Signature=${signature}`,
  };
}

async function httpPublish(httpHost, channel, headers) {
  const body = JSON.stringify({ channel, events: [JSON.stringify({ type: 'spike', at: new Date().toISOString() })] });
  const resolved = typeof headers === 'function' ? headers(body) : headers;
  const response = await fetch(`https://${httpHost}/event`, { method: 'POST', headers: resolved, body });
  return { status: response.status, text: await response.text() };
}

class Socket {
  constructor(realtimeHost, httpHost, token) {
    this.httpHost = httpHost;
    this.token = token;
    this.messages = [];
    this.waiters = [];
    const header = Buffer.from(JSON.stringify({ host: httpHost, Authorization: token })).toString('base64url');
    this.ws = new WebSocket(`wss://${realtimeHost}/event/realtime`, ['aws-appsync-event-ws', `header-${header}`]);
    this.ws.addEventListener('message', (e) => this.push(JSON.parse(String(e.data))));
    this.ws.addEventListener('close', (e) => this.push({ type: '_closed', code: e.code, reason: e.reason }));
    this.ws.addEventListener('error', () => this.push({ type: '_error' }));
  }

  push(message) {
    this.messages.push(message);
    for (const waiter of [...this.waiters]) {
      if (waiter.match(message)) {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        waiter.resolve(message);
      }
    }
  }

  waitFor(match, timeoutMs = 5000) {
    const found = this.messages.find(match);
    if (found) {
      return Promise.resolve(found);
    }
    return new Promise((resolve) => {
      const waiter = { match, resolve };
      this.waiters.push(waiter);
      setTimeout(() => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) {
          this.waiters.splice(i, 1);
          resolve({ type: '_timeout' });
        }
      }, timeoutMs);
    });
  }

  async open() {
    const opened = await new Promise((resolve) => {
      this.ws.addEventListener('open', () => resolve(true), { once: true });
      this.ws.addEventListener('close', () => resolve(false), { once: true });
      this.ws.addEventListener('error', () => resolve(false), { once: true });
    });
    if (!opened) {
      return { type: '_refused' };
    }
    this.ws.send(JSON.stringify({ type: 'connection_init' }));
    return this.waitFor((m) => ['connection_ack', 'connection_error', '_closed', '_error'].includes(m.type));
  }

  auth() {
    return { host: this.httpHost, Authorization: this.token };
  }

  async subscribe(channel) {
    const id = randomUUID();
    this.ws.send(JSON.stringify({ type: 'subscribe', id, channel, authorization: this.auth() }));
    return { id, reply: await this.waitFor((m) => m.id === id || m.type === '_closed') };
  }

  async publish(channel) {
    const id = randomUUID();
    this.ws.send(JSON.stringify({
      type: 'publish', id, channel, events: [JSON.stringify({ type: 'spike' })], authorization: this.auth(),
    }));
    return this.waitFor((m) => m.id === id || m.type === '_closed');
  }

  close() {
    this.ws.close();
  }
}

function describe(message) {
  if (message.errors) {
    return `${message.type}: ${message.errors.map((e) => e.errorType ?? e.message).join(', ')}`;
  }
  return message.type;
}

async function main() {
  const outputs = stackOutputs();
  const httpHost = outputs.HttpHost;
  const realtimeHost = outputs.RealtimeHost;
  const region = httpHost.split('.')[2];
  const key = publisherKey();
  const apiKey = firebaseApiKey();
  console.log(`Event API ${httpHost} (${region})`);

  const a = await anonymousUser(apiKey);
  const b = await anonymousUser(apiKey);
  const sockets = [];
  try {
    const bad = new Socket(realtimeHost, httpHost, 'not-a-token');
    sockets.push(bad);
    const badOpen = await bad.open();
    record('garbage token cannot connect', badOpen.type !== 'connection_ack', describe(badOpen));

    const sa = new Socket(realtimeHost, httpHost, a.token);
    sockets.push(sa);
    const ack = await sa.open();
    record('anonymous token connects', ack.type === 'connection_ack', describe(ack));

    const own = await sa.subscribe(`/fuel/users/${a.uid}/*`);
    record('subscribe own channel', own.reply.type === 'subscribe_success', describe(own.reply));

    const other = await sa.subscribe(`/fuel/users/${b.uid}/*`);
    record("subscribe another uid's channel is refused", other.reply.type === 'subscribe_error', describe(other.reply));

    const allUsers = await sa.subscribe('/fuel/users/*');
    record('subscribe /fuel/users/* is refused', allUsers.reply.type === 'subscribe_error', describe(allUsers.reply));

    const everything = await sa.subscribe('/fuel/*');
    record('subscribe /fuel/* is refused', everything.reply.type === 'subscribe_error', describe(everything.reply));

    const wsPub = await sa.publish(`/fuel/users/${a.uid}/fillups`);
    record('OIDC publish over WebSocket is refused', wsPub.type === 'publish_error', describe(wsPub));

    const oidcHttp = await httpPublish(httpHost, `/fuel/users/${a.uid}/fillups`, {
      'content-type': 'application/json', authorization: a.token,
    });
    record('OIDC publish over HTTP is refused', oidcHttp.status >= 400, `HTTP ${oidcHttp.status}`);

    const iamOwn = await httpPublish(httpHost, `/fuel/users/${a.uid}/fillups`,
      (body) => signedHeaders(httpHost, region, body, key));
    record('IAM publish over HTTP succeeds', iamOwn.status === 200, `HTTP ${iamOwn.status} ${iamOwn.text}`);
    const data = await sa.waitFor((m) => m.type === 'data' && m.id === own.id);
    record('subscriber receives the IAM event', data.type === 'data', data.type === 'data' ? JSON.stringify(data) : data.type);

    const countBefore = sa.messages.filter((m) => m.type === 'data').length;
    const iamOther = await httpPublish(httpHost, `/fuel/users/${b.uid}/fillups`,
      (body) => signedHeaders(httpHost, region, body, key));
    await new Promise((r) => setTimeout(r, 2000));
    const countAfter = sa.messages.filter((m) => m.type === 'data').length;
    record("another uid's event does not arrive", iamOther.status === 200 && countAfter === countBefore,
      `HTTP ${iamOther.status}`);

    const idToken = process.env.FUEL_ID_TOKEN;
    if (idToken) {
      const uid = uidFromToken(idToken);
      const su = new Socket(realtimeHost, httpHost, idToken);
      sockets.push(su);
      const uAck = await su.open();
      record('signed-in user token connects', uAck.type === 'connection_ack', describe(uAck));
      const uOwn = await su.subscribe(`/fuel/users/${uid}/*`);
      record('signed-in user subscribes own channel', uOwn.reply.type === 'subscribe_success', describe(uOwn.reply));
      const uOther = await su.subscribe(`/fuel/users/${a.uid}/*`);
      record("signed-in user is refused another uid's channel", uOther.reply.type === 'subscribe_error',
        describe(uOther.reply));
    } else {
      console.log('SKIP  signed-in user checks (FUEL_ID_TOKEN not set)');
    }
  } finally {
    sockets.forEach((s) => s.close());
    await deleteUser(apiKey, a.token);
    await deleteUser(apiKey, b.token);
  }

  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(`ERROR  ${error.message}`);
  process.exitCode = 1;
});
