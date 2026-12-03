/** Futu REST market update. Add this file alongside the complete Code.gs.
 * Production writes and trigger installation require both explicit safety flags.
 */
const FUTU_MARKET_HOST = 'https://webapi.futunn.com';
const FUTU_MARKET_SYMBOLS = Object.freeze({ hsi: 'HK.800000', tracker2800: 'HK.02800', spy: 'US.SPY', qqq: 'US.QQQ' });

// Normalize PKCS#8 PEM without changing or logging the stored secret.
function futuNormalizePrivateKey_(raw) {
  const value = String(raw || '').replace(/\\r\\n|\\n|\\r/g, '\n').trim();
  if (!value) return '';
  const match = value.match(/^-----BEGIN PRIVATE KEY-----([\s\S]*?)-----END PRIVATE KEY-----$/);
  if (!match) throw new Error('Expected an unencrypted PKCS#8 private key');
  const body = match[1].replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body) || body.length % 4 !== 0) throw new Error('Invalid private key encoding');
  return '-----BEGIN PRIVATE KEY-----\n' + body.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----';
}

// Owner-only editor diagnostic; no secrets or market writes.
function testFutuConnection() {
  const result = futuQuotePermissions_();
  console.log(JSON.stringify(result));
}

function futuSignedGet_(path, params) {
  const properties = PropertiesService.getScriptProperties();
  const apiKey = properties.getProperty('FUTU_API_KEY');
  const privateKey = futuNormalizePrivateKey_(properties.getProperty('FUTU_PRIVATE_KEY'));
  if (!apiKey || !privateKey) throw new Error('Futu credentials are not configured');
  const query = Object.entries(params || {}).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&');
  const timestamp = String(Date.now());
  const signatureText = [timestamp, 'GET', path, query, ''].join('\n');
  let signature;
  try {
    signature = Utilities.base64Encode(Utilities.computeRsaSha256Signature(signatureText, privateKey));
  } catch (error) {
    throw new Error('Futu RSA-SHA256 signing failed; check the configured key and algorithm');
  }
  const options = { method: 'get', headers: { 'X-Api-Key': apiKey, 'X-Timestamp': timestamp, 'X-Nonce': Utilities.getUuid(), Authorization: signature }, muteHttpExceptions: true, followRedirects: false };
  let response;
  try { response = UrlFetchApp.fetch(FUTU_MARKET_HOST + path + (query ? `?${query}` : ''), options); }
  catch (error) { throw new Error('Futu request could not be completed'); }
  const status = response.getResponseCode();
  if (status !== 200) throw new Error(`Futu request failed with HTTP ${status}`);
  let payload;
  try { payload = JSON.parse(response.getContentText()); } catch (error) { throw new Error('Futu returned invalid JSON'); }
  if (payload.ret_code !== 0 || !payload.data) throw new Error(`Futu market data request failed: ${Number.isInteger(payload.ret_code) ? payload.ret_code : 'unknown'}`);
  return payload;
}

// Read-only diagnostics return no credentials, account identifiers or prices.
function futuQuotePermissions_() {
  const result = futuSignedGet_('/api/v1.0/quote/permissions', {}).data;
  return { open_api_granted: result.open_api_granted === true, history_kline_limit: Number(result.quotas?.history_kline_limit || 0) };
}

// Fetch daily unadjusted bars. The caller must validate trading days, completeness,
// permissions and usage rights before treating any returned value as publishable.
function futuHistoryPage_(instrument, start, end, pageToken) {
  const symbol = FUTU_MARKET_SYMBOLS[instrument];
  if (!symbol || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) throw new Error('Invalid historical request');
  const params = { start, end, ktype: 2, autype: 0 };
  if (pageToken) {
    if (!/^[a-f0-9]{48}$/.test(pageToken)) throw new Error('Invalid Futu page token');
    params.page_token = pageToken;
  }
  return futuSignedGet_(`/api/v1.0/quote/${symbol}/history-kline`, params);
}

function futuTradingDays_(market, start, end) {
  if (!['HK', 'US'].includes(market) || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) throw new Error('Invalid trading calendar request');
  return futuSignedGet_('/api/v1.0/quote/trading-days', { market, start, end }).data;
}

// Diagnostics are restricted to the existing AVA Admin session.
function futuAdminRequest_(body) {
  if (body.appId !== APP_ID) fail_('Invalid App ID');
  verifyAdminSession_(body.adminSessionProof, APP_ID + ':official-write:configuration');
  if (body.mode === 'diagnostics') {
    const props = PropertiesService.getScriptProperties();
    const configured = Boolean(props.getProperty('FUTU_API_KEY') && props.getProperty('FUTU_PRIVATE_KEY'));
    if (!configured) return { ok: true, success: true, configured: false };
    return { ok: true, success: true, configured: true, permissions: futuQuotePermissions_(), status: futuStatus_() };
  }
  if (body.mode === 'status') return { ok: true, success: true, status: futuStatus_() };
  if (body.mode === 'refresh' || body.mode === 'initialize') return futuUpdate_(body.mode);
  fail_('Invalid market operation');
}

function futuStatus_() {
  const props = PropertiesService.getScriptProperties();
  const cutoffs = {};
  for (const row of readMarketHistory_().rows) {
    if (Object.prototype.hasOwnProperty.call(FUTU_MARKET_SYMBOLS, row.instrument_id) && (!cutoffs[row.instrument_id] || cutoffs[row.instrument_id] < row.observation_date)) cutoffs[row.instrument_id] = row.observation_date;
  }
  return { last_success: props.getProperty('FUTU_MARKET_LAST_SUCCESS') || '', status: props.getProperty('FUTU_MARKET_STATUS') || 'never', error: props.getProperty('FUTU_MARKET_ERROR') || '', enabled: props.getProperty('FUTU_MARKET_UPDATE_ENABLED') === 'true', cutoffs };
}

function futuHistoryAll_(instrument, start, end) {
  let params = { start, end, ktype: 2, autype: 0 };
  const path = `/api/v1.0/quote/${FUTU_MARKET_SYMBOLS[instrument]}/history-kline`;
  let bars = [], seen = new Set();
  for (let page = 0; page < 100; page++) {
    const response = futuSignedGet_(path, params);
    if (!Array.isArray(response.data.kline_list)) throw new Error('Invalid history response');
    bars = bars.concat(response.data.kline_list);
    const hasMore = response.pagination?.has_more;
    if (hasMore === false || (hasMore == null && !response.data.next_time)) return bars;
    const token = response.pagination?.next_page_token;
    const next = response.data.next_time;
    if (token) {
      if (!/^[a-f0-9]{48}$/.test(token) || seen.has(token)) throw new Error('Invalid history pagination');
      seen.add(token); params = { start, ktype: 2, autype: 0, page_token: token };
    } else {
      if (!Number.isSafeInteger(next) || next <= 0 || seen.has(String(next))) throw new Error('Invalid history pagination');
      seen.add(String(next)); params = { start, next_time: next, ktype: 2, autype: 0 };
    }
  }
  throw new Error('History pagination limit exceeded');
}

function futuMonthlyRows_(instrument, start, end, calendar, bars, verifiedAt) {
  if (!Array.isArray(calendar) || !Array.isArray(bars)) throw new Error('Invalid market response');
  const expected = new Map();
  for (const day of calendar) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.time || '') || day.time < start || day.time > end) throw new Error('Invalid calendar response');
    const month = day.time.slice(0, 7);
    if (!expected.has(month) || expected.get(month) < day.time) expected.set(month, day.time);
  }
  const byDate = new Map();
  for (const bar of bars) {
    const date = String(bar.date || '');
    if (!/^\d{8}$/.test(date)) throw new Error('Invalid daily observation');
    const day = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
    if (Number.isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day || day < start || day > end || !Number.isFinite(bar.close) || bar.close <= 0 || byDate.has(day)) throw new Error('Invalid daily observation');
    byDate.set(day, bar.close);
  }
  if (!expected.size || !byDate.size) throw new Error('No market observations');
  const firstBar = [...byDate.keys()].sort()[0].slice(0, 7);
  const months = [...expected.keys()].filter(month => month >= firstBar).sort();
  if (months.at(-1) !== end.slice(0, 7)) throw new Error('Latest completed month unavailable');
  return months.map(month => {
    const day = expected.get(month);
    if (!byDate.has(day)) throw new Error('Missing final trading day observation');
    return [instrument, day, byDate.get(day), 'price_ex_dividends', 'https://open.futunn.com', verifiedAt, 'FUTU_DISPLAY_RIGHTS_CONFIRMED'];
  });
}

function futuUpdate_(mode) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('FUTU_MARKET_UPDATE_ENABLED') !== 'true' || props.getProperty('FUTU_DISPLAY_RIGHTS_CONFIRMED') !== 'true') throw new Error('Market updates or display rights are not enabled');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const now = new Date();
    const current = Utilities.formatDate(now, 'Asia/Hong_Kong', 'yyyy-MM');
    const [year, month] = current.split('-').map(Number);
    const last = new Date(Date.UTC(year, month - 1, 0));
    const end = Utilities.formatDate(last, 'UTC', 'yyyy-MM-dd');
    const start = mode === 'initialize' ? `${year - 20}-${String(month).padStart(2, '0')}-01` : `${end.slice(0, 7)}-01`;
    const verifiedAt = Utilities.formatDate(now, 'Asia/Hong_Kong', 'yyyy-MM-dd');
    const calendars = {};
    for (const market of ['HK', 'US']) calendars[market] = futuTradingDays_(market, start, end).trading_days;
    const additions = [];
    for (const instrument of Object.keys(FUTU_MARKET_SYMBOLS)) {
      const market = instrument === 'hsi' || instrument === 'tracker2800' ? 'HK' : 'US';
      additions.push(...futuMonthlyRows_(instrument, start, end, calendars[market], futuHistoryAll_(instrument, start, end), verifiedAt));
    }
    futuCommitRows_(additions);
    // Status failures must not misreport a successfully verified Sheet write.
    try {
      props.setProperty('FUTU_MARKET_LAST_SUCCESS', now.toISOString());
      props.setProperty('FUTU_MARKET_STATUS', 'success');
      props.deleteProperty('FUTU_MARKET_ERROR');
    } catch (error) { /* Observations remain available and a later retry is idempotent. */ }
    let status;
    try { status = futuStatus_(); } catch (error) { status = { status: 'success', last_success: now.toISOString(), cutoffs: {} }; }
    return { ok: true, success: true, status };
  } catch (error) {
    try {
      props.setProperty('FUTU_MARKET_STATUS', 'failed');
      props.setProperty('FUTU_MARKET_ERROR', 'Market update failed. Check Futu permissions and configuration.');
    } catch (ignored) { /* Preserve the original sanitized failure. */ }
    throw new Error('Market update failed; verify the market Sheet before retrying');
  } finally { lock.releaseLock(); }
}

function futuCommitRows_(additions) {
  const name = 'Saving_Market_Monthly', sheet = sheet_(name);
  const expectedHeaders = ['instrument_id', 'observation_date', 'unadjusted_close', 'basis', 'source_url', 'verified_at', 'rights_reference'];
  const headers = sheet.getRange(1, 1, 1, expectedHeaders.length).getValues()[0];
  if (JSON.stringify(headers) !== JSON.stringify(expectedHeaders) || sheet.getLastColumn() > headers.length) throw new Error('Invalid market sheet schema');
  const existing = readMarketHistory_().rows;
  const existingByMonth = new Map(existing.map(row => [`${row.instrument_id}:${String(row.observation_date).slice(0, 7)}`, row]));
  if (existingByMonth.size !== existing.length) throw new Error('Duplicate existing month');
  const pending = [];
  for (const row of additions) {
    const id = `${row[0]}:${row[1].slice(0, 7)}`, previous = existingByMonth.get(id);
    if (previous) {
      if (previous.observation_date !== row[1] || Number(previous.unadjusted_close) !== row[2] || previous.basis !== row[3]) throw new Error('Conflicting market observation');
      continue;
    }
    existingByMonth.set(id, { observation_date: row[1] });
    pending.push(row);
  }
  if (!pending.length) return;
  const first = sheet.getLastRow() + 1;
  if (first + pending.length - 1 > sheet.getMaxRows()) throw new Error('Market sheet capacity insufficient');
  try {
    sheet.getRange(first, 1, pending.length, headers.length).setValues(pending);
    SpreadsheetApp.flush();
    const readback = sheet.getRange(first, 1, pending.length, headers.length).getValues();
    if (JSON.stringify(readback) !== JSON.stringify(pending)) throw new Error('Read-back mismatch');
  } catch (error) {
    sheet.getRange(first, 1, pending.length, headers.length).clearContent();
    SpreadsheetApp.flush();
    throw error;
  }
}

// Install a single daily HK 10:00 check. The first seven days provide bounded retries.
function installFutuMarketTrigger() {
  const properties = PropertiesService.getScriptProperties();
  if (properties.getProperty('FUTU_MARKET_UPDATE_ENABLED') !== 'true' || properties.getProperty('FUTU_DISPLAY_RIGHTS_CONFIRMED') !== 'true') throw new Error('Complete market verification before installing the trigger');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const triggers = ScriptApp.getProjectTriggers().filter(trigger => trigger.getHandlerFunction() === 'futuMonthlyTrigger');
    if (triggers.length === 0) ScriptApp.newTrigger('futuMonthlyTrigger').timeBased().everyDays(1).atHour(10).inTimezone('Asia/Hong_Kong').create();
    else if (triggers.length !== 1) throw new Error('Duplicate market triggers require review');
  } finally { lock.releaseLock(); }
}

function futuMonthlyTrigger() {
  const today = Utilities.formatDate(new Date(), 'Asia/Hong_Kong', 'yyyy-MM-dd');
  if (Number(today.slice(8)) > 7) return;
  const status = futuStatus_();
  if (status.last_success && Utilities.formatDate(new Date(status.last_success), 'Asia/Hong_Kong', 'yyyy-MM') === today.slice(0, 7)) return;
  futuUpdate_('refresh');
}
