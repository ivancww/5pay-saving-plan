const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign, verify } = require('node:crypto');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
let signed, request;
const context = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: key => ({ FUTU_API_KEY: 'test-key', FUTU_PRIVATE_KEY: pem })[key] }) },
  Utilities: { getUuid: () => 'abc-123', computeRsaSha256Signature: (value, key) => { signed = value; return sign('RSA-SHA256', Buffer.from(value), key); }, base64Encode: bytes => Buffer.from(bytes).toString('base64') },
  UrlFetchApp: { fetch: (url, opts) => { request = { url, opts }; return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ret_code: 0, data: { kline_list: [] } }) }; } },
  Date, Object, JSON, Number, String, Error, encodeURIComponent
};
vm.runInNewContext(readFileSync('gas/FutuMarket.gs', 'utf8') + "\nfutuHistoryPage_('qqq','2026-01-01','2026-11-30');", context);
const url = new URL(request.url);
assert.equal(url.pathname, '/api/v1.0/quote/US.QQQ/history-kline');
assert.equal(url.search, '?start=2026-01-01&end=2026-11-30&ktype=2&autype=0');
assert.equal(signed, [request.opts.headers['X-Timestamp'], 'GET', url.pathname, url.search.slice(1), ''].join('\n'));
assert.equal(verify('RSA-SHA256', Buffer.from(signed), publicKey, Buffer.from(request.opts.headers.Authorization, 'base64')), true);
assert.equal(request.opts.headers['X-Nonce'], 'abc-123');
assert.equal(request.opts.followRedirects, false);
assert.ok(!request.url.includes('test-key'));
console.log('Futu REST signature and unadjusted historical request verified with generated keys');
