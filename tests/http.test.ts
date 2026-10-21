import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mock } from 'node:test';
import { request as httpRequest } from 'node:http';
import { pinnedFetch, fetchText, withFetchSignal, attr, stripTags } from '../lib/http';
import type { lookup } from 'node:dns/promises';
const dns = (addresses: string[]) => (async () => addresses.map(address => ({ address, family: 4 }))) as unknown as typeof lookup;

test('DNS-pinned transport rejects any private result before network I/O', async () => {
  for (const addresses of [['127.0.0.1'], ['10.0.0.1'], ['169.254.169.254'], ['93.184.216.34', '192.168.1.1']])
    await assert.rejects(pinnedFetch('https://example.com', 100, 'GET', dns(addresses)), /Private network/);
});
test('unsafe credentials, ports and protocols refused before DNS', async () => {
  for (const url of ['http://localhost', 'http://user:password@example.com', 'http://example.com:8080', 'file:///etc/passwd']) await assert.rejects(pinnedFetch(url));
});
test('parent abort prevents DNS and outgoing request without raw fetch retry', async () => {
  const raw = mock.method(globalThis, 'fetch', async () => { throw new Error('Raw fetch forbidden'); });
  try {
    const controller = new AbortController(); controller.abort(); let calls = 0;
    await assert.rejects(withFetchSignal(controller.signal, () => pinnedFetch('https://example.com', 100, 'GET', (async () => { calls++; return []; }) as unknown as typeof lookup)));
    assert.equal(await withFetchSignal(controller.signal, () => fetchText('https://example.com')), null);
    assert.equal(calls, 0); assert.equal(raw.mock.callCount(), 0);
  } finally { raw.mock.restore(); }
});
test('private literal refusal never falls through to raw fetch', async () => {
  const raw = mock.method(globalThis, 'fetch', async () => { throw new Error('Raw fetch forbidden'); });
  try { assert.equal(await fetchText('http://127.0.0.1'), null); assert.equal(raw.mock.callCount(), 0); }
  finally { raw.mock.restore(); }
});
test('empty DNS answer fails closed and helpers keep extracted content inert', async () => {
  await assert.rejects(pinnedFetch('https://example.com', 100, 'GET', dns([])), /Empty DNS answer/);
  assert.equal(stripTags('<script>bad()</script><style>bad</style><p>Useful</p>'), 'Useful');
  assert.equal(attr('<a href="https://example.com">', 'href'), 'https://example.com');
});

// Deterministic fake socket transport: no outgoing requests, including no private-network probes.
function transport(responses: { status: number; location?: string; bytes?: number }[]) {
  const calls: { url: URL; options: any }[] = [];
  const request = ((url: URL, options: any, respond: any) => {
    calls.push({ url, options });
    const req = new EventEmitter() as any;
    req.destroy = (error: Error) => { req.emit('error', error); req.emit('close'); };
    req.end = () => {
      const response = responses.shift()!;
      const res = new EventEmitter() as any;
      res.statusCode = response.status; res.headers = { location: response.location };
      res.destroy = (error: Error) => { res.emit('error', error); req.emit('close'); };
      respond(res);
      queueMicrotask(() => { res.emit('data', Buffer.alloc(response.bytes || 2)); res.emit('end'); req.emit('close'); });
    };
    return req;
  }) as typeof httpRequest;
  return { request, calls };
}
test('pinned lookup supports Node autoSelectFamily all:true and preserves host/SNI', async () => {
  const t = transport([{ status: 200 }]);
  await pinnedFetch('https://example.com/path', 100, 'GET', dns(['93.184.216.34']), t.request);
  const { url, options } = t.calls[0];
  assert.equal(url.hostname, 'example.com'); assert.equal(options.servername, 'example.com');
  options.lookup('example.com', { all: true }, (err: unknown, addresses: unknown) => { assert.equal(err, null); assert.deepEqual(addresses, [{ address: '93.184.216.34', family: 4 }]); });
  options.lookup('example.com', {}, (err: unknown, address: unknown, family: unknown) => { assert.equal(address, '93.184.216.34'); assert.equal(family, 4); });
});
test('private redirect and DNS rebinding refuse second socket and never raw fetch', async () => {
  const raw = mock.method(globalThis, 'fetch', async () => { throw new Error('Raw fetch forbidden'); });
  try {
    const literal = transport([{ status: 302, location: 'http://127.0.0.1/' }]);
    await assert.rejects(pinnedFetch('https://example.com', 100, 'GET', dns(['93.184.216.34']), literal.request), /Unsafe URL/);
    assert.equal(literal.calls.length, 1);
    let count = 0;
    const rebound = transport([{ status: 302, location: '/next' }]);
    await assert.rejects(pinnedFetch('https://example.com', 100, 'GET', (async () => [{ address: ++count === 1 ? '93.184.216.34' : '10.0.0.1', family: 4 }]) as unknown as typeof lookup, rebound.request), /Private network/);
    assert.equal(rebound.calls.length, 1); assert.equal(raw.mock.callCount(), 0);
  } finally { raw.mock.restore(); }
});
test('response cap remains enforced and abort during DNS promptly cancels before socket', async () => {
  const t = transport([{ status: 200, bytes: 2_000_001 }]);
  await assert.rejects(pinnedFetch('https://example.com', 100, 'GET', dns(['93.184.216.34']), t.request), /Response too large/);
  const controller = new AbortController();
  const never = (async () => new Promise(() => {})) as unknown as typeof lookup;
  const pending = withFetchSignal(controller.signal, () => pinnedFetch('https://example.com', 5000, 'GET', never, t.request));
  controller.abort(); await assert.rejects(pending); assert.equal(t.calls.length, 1);
});
