// The server's four rules behind the Cloudflare Tunnel (handbook, Module 5).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { addSecurityHeaders, guardRequest, hostnameFromHostHeader, isCrossSiteSubmission, isUnusedBuiltIn, refusedMethod, type GuardSettings } from '../src/lib/request-guard.ts';

const live: GuardSettings = {
  allowedHosts: ['surronking.com', 'www.surronking.com', 'new.surronking.com', 'localhost', '127.0.0.1'],
  behindCloudflare: true,
};
const stage: GuardSettings = { allowedHosts: ['localhost', '127.0.0.1'], behindCloudflare: false };

const req = (hostname: string, clientAddress: string, headers: Record<string, string> = {}) =>
  ({ hostname, clientAddress, headers: new Headers(headers) });
const fromTunnel = { 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-proto': 'https' };

describe('hostnameFromHostHeader', () => {
  test('reads the name from the Host header, without the port', () => {
    assert.equal(hostnameFromHostHeader('new.surronking.com'), 'new.surronking.com');
    assert.equal(hostnameFromHostHeader('localhost:8080'), 'localhost');
    assert.equal(hostnameFromHostHeader('Evil.Example:443'), 'evil.example');
    assert.equal(hostnameFromHostHeader('[::1]:8080'), '[::1]');
    for (const bad of [null, undefined, '', 'a b', 'evil.example:notaport']) assert.equal(hostnameFromHostHeader(bad), '', String(bad));
  });
});

describe('guardRequest', () => {
  test('1. answers only for the names in ALLOWED_HOSTS', () => {
    for (const host of ['surronking.com', 'WWW.surronking.com', 'new.surronking.com', 'surronking.com.', 'localhost']) {
      assert.equal(guardRequest(req(host, '127.0.0.1'), live).allowed, true, host);
    }
    for (const host of ['evil.example', 'surronking.com.evil.example', 'old.surronking.com', '']) {
      assert.equal(guardRequest(req(host, '127.0.0.1'), live).allowed, false, host);
    }
    assert.equal(guardRequest(req('new.surronking.com', '127.0.0.1'), stage).allowed, false, 'stage only answers on this PC');
  });

  test('2. uses CF-Connecting-IP only when BEHIND_CLOUDFLARE is on and the request came from this machine', () => {
    assert.equal(guardRequest(req('new.surronking.com', '127.0.0.1', fromTunnel), live).visitorIp, '203.0.113.7');
    assert.equal(guardRequest(req('new.surronking.com', '::1', fromTunnel), live).visitorIp, '203.0.113.7');
    // A direct outside connection: the header could be faked, so it is ignored.
    assert.equal(guardRequest(req('surronking.com', '198.51.100.9', fromTunnel), live).visitorIp, '198.51.100.9');
    // Setting off (stage): ignored even from this machine.
    assert.equal(guardRequest(req('localhost', '127.0.0.1', fromTunnel), stage).visitorIp, '127.0.0.1');
    // Not an address: ignored.
    assert.equal(guardRequest(req('surronking.com', '127.0.0.1', { 'cf-connecting-ip': 'nonsense' }), live).visitorIp, '127.0.0.1');
  });

  test('3. sends noindex on every name except surronking.com and www.surronking.com', () => {
    assert.equal(guardRequest(req('surronking.com', '127.0.0.1'), live).noindex, false);
    assert.equal(guardRequest(req('www.surronking.com', '127.0.0.1'), live).noindex, false);
    for (const host of ['new.surronking.com', 'localhost', '127.0.0.1']) {
      assert.equal(guardRequest(req(host, '127.0.0.1'), live).noindex, true, host);
    }
  });

  test('4. treats a request as secure when the forwarded protocol is https, from the tunnel only', () => {
    assert.equal(guardRequest(req('new.surronking.com', '127.0.0.1', fromTunnel), live).secure, true);
    assert.equal(guardRequest(req('new.surronking.com', '127.0.0.1', { 'x-forwarded-proto': 'http' }), live).secure, false);
    assert.equal(guardRequest(req('new.surronking.com', '127.0.0.1'), live).secure, false);
    assert.equal(guardRequest(req('surronking.com', '198.51.100.9', fromTunnel), live).secure, false);
    assert.equal(guardRequest(req('localhost', '127.0.0.1', fromTunnel), stage).secure, false);
  });
});

describe('isCrossSiteSubmission (replaces Astro checkOrigin)', () => {
  const h = (headers: Record<string, string>) => new Headers(headers);
  test('lets our own form posts through, also behind the tunnel', () => {
    assert.equal(isCrossSiteSubmission('POST', h({ 'sec-fetch-site': 'same-origin' }), 'new.surronking.com'), false);
    // Older browser, no Sec-Fetch-Site: the Origin names the host that was asked for.
    assert.equal(isCrossSiteSubmission('POST', h({ origin: 'https://new.surronking.com' }), 'new.surronking.com'), false);
    assert.equal(isCrossSiteSubmission('POST', h({ origin: 'http://localhost:8081' }), 'localhost'), false);
    // Typed address or a tool like curl: no browser headers at all.
    assert.equal(isCrossSiteSubmission('POST', h({}), 'localhost'), false);
    assert.equal(isCrossSiteSubmission('POST', h({ 'sec-fetch-site': 'none' }), 'localhost'), false);
  });
  test('refuses posts from other websites', () => {
    for (const site of ['cross-site', 'same-site']) {
      assert.equal(isCrossSiteSubmission('POST', h({ 'sec-fetch-site': site }), 'surronking.com'), true, site);
    }
    for (const origin of ['https://evil.example', 'https://surronking.com.evil.example', 'null', 'not a url']) {
      assert.equal(isCrossSiteSubmission('POST', h({ origin }), 'surronking.com'), true, origin);
    }
    assert.equal(isCrossSiteSubmission('PUT', h({ 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' }), 'surronking.com'), true);
  });
  test('never blocks reading a page', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      assert.equal(isCrossSiteSubmission(method, h({ 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }), 'surronking.com'), false, method);
    }
  });
});

describe('addSecurityHeaders', () => {
  test('no framing, no type guessing, a referrer policy; a page keeps its own value', () => {
    const headers = new Headers({ 'Referrer-Policy': 'no-referrer' });
    addSecurityHeaders(headers);
    assert.equal(headers.get('X-Frame-Options'), 'DENY');
    assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
    assert.match(headers.get('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
    assert.match(headers.get('Content-Security-Policy') ?? '', /form-action 'self' https:\/\/checkout\.stripe\.com/);
    assert.equal(headers.get('Referrer-Policy'), 'no-referrer');
  });

  test('scripts: files from this site only, nothing written into a page (Module 13)', () => {
    const headers = new Headers();
    addSecurityHeaders(headers);
    const csp = headers.get('Content-Security-Policy') ?? '';
    assert.match(csp, /(^|; )script-src 'self'(;|$)/);
    assert.match(csp, /script-src-attr 'none'/);
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/);
  });
});

describe('methods Astro cannot take (second pre-launch audit, 2026-12-10)', () => {
  test('TRACE, TRACK and CONNECT get a plain 405 with the security headers; normal methods pass', () => {
    for (const m of ['TRACE', 'trace', 'TRACK', 'CONNECT']) {
      const r = refusedMethod(m);
      assert.equal(r?.status, 405, m);
      assert.equal(r?.headers.allow, 'GET, HEAD, POST');
      assert.equal(r?.headers['x-content-type-options'], 'nosniff');
    }
    for (const m of ['GET', 'HEAD', 'POST', 'OPTIONS', 'PUT', 'DELETE', undefined]) assert.equal(refusedMethod(m), undefined, String(m));
  });

  test('src/start.ts answers them before the adapter', () => {
    const start = readFileSync(path.join(import.meta.dirname, '..', 'src', 'start.ts'), 'utf8');
    assert.match(start, /refusedMethod\(req\.method\)/);
    assert.match(start, /removeAllListeners\('request'\)/);
  });
});

describe("Astro's unused built-in endpoints (second pre-launch audit, 2026-12-10)", () => {
  test('/_image and /_server-islands are closed; our own pages are not', () => {
    for (const p of ['/_image', '/_IMAGE', '/_image/', '/_server-islands/x']) assert.equal(isUnusedBuiltIn(p), true, p);
    for (const p of ['/', '/_astro/a.js', '/photos/x.webp', '/images', '/_imagex']) assert.equal(isUnusedBuiltIn(p), false, p);
  });
});
