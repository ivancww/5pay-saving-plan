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

// Read the complete rolling window before any Sheet mutation.
function futuRollingRows_() {
  const now = new Date();
  const [year, month] = Utilities.formatDate(now, 'Asia/Hong_Kong', 'yyyy-MM').split('-').map(Number);
  const start = (year - 20) + '-' + String(month).padStart(2, '0') + '-01';
  const end = Utilities.formatDate(new Date(Date.UTC(year, month - 1, 0)), 'UTC', 'yyyy-MM-dd');
  const latest = end.slice(0, 7);
  const verifiedAt = Utilities.formatDate(now, 'Asia/Hong_Kong', 'yyyy-MM-dd');
  const rows = [];
  for (const id of Object.keys(FUTU_MARKET_SYMBOLS)) {
    const path = '/api/v1.0/quote/' + FUTU_MARKET_SYMBOLS[id] + '/history-kline';
    const bars = futuSignedGet_(path, {start, end, ktype: 4, autype: 0, num: 240}).data.kline_list;
    if (!Array.isArray(bars) || bars.length !== 240) throw new Error('Incomplete monthly history: ' + id);
    const sorted = bars.slice().sort((a,b) => Number(a.date)-Number(b.date));
    const daily = futuHistoryPage_(id, latest + '-01', end).data.kline_list;
    if (!Array.isArray(daily) || !daily.length) throw new Error('Missing latest daily history: ' + id);
    const market = id === 'hsi' || id === 'tracker2800' ? 'HK' : 'US';
    const calendar = futuTradingDays_(market, latest + '-01', end).trading_days;
    if (!Array.isArray(calendar) || !calendar.length || calendar.some(d => !/^\d{4}-\d{2}-\d{2}$/.test(d.time || '') || d.time < latest + '-01' || d.time > end)) throw new Error('Invalid latest calendar: ' + id);
    const lastDay = calendar.map(d => d.time).sort().pop();
    const last = daily.slice().sort((a,b) => Number(a.date)-Number(b.date)).pop();
    if (String(last.date) !== lastDay.replace(/-/g,'') || !Number.isFinite(last.close) || last.close !== sorted[239].close) throw new Error('Latest close mismatch: ' + id);
    sorted.forEach((bar,i) => {
      const expected = Utilities.formatDate(new Date(Date.UTC(year - 20, month - 1 + i, 1)), 'UTC', 'yyyy-MM-dd');
      if (String(bar.date) !== expected.replace(/-/g,'') || !Number.isFinite(bar.close) || bar.close <= 0) throw new Error('Invalid monthly observation: ' + id);
      rows.push([id, i === 239 ? lastDay : expected, bar.close, 'price_ex_dividends', 'https://open.futunn.com', verifiedAt, 'FUTU_DISPLAY_RIGHTS_CONFIRMED']);
    });
  }
  return rows;
}

function testFutuRollingWindow() {
  const rows = futuRollingRows_();
  for (const id of Object.keys(FUTU_MARKET_SYMBOLS)) {
    const series = rows.filter(r => r[0] === id);
    console.log(JSON.stringify({instrument:id,count:series.length,firstDate:series[0][1],lastDate:series[239][1],lastClose:series[239][2]}));
  }
}

function futuUpdate_(mode) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('FUTU_MARKET_UPDATE_ENABLED') !== 'true' || props.getProperty('FUTU_DISPLAY_RIGHTS_CONFIRMED') !== 'true') throw new Error('Market updates or display rights are not enabled');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    futuCommitRows_(futuRollingRows_());
    try {
      props.setProperty('FUTU_MARKET_LAST_SUCCESS', new Date().toISOString());
      props.setProperty('FUTU_MARKET_STATUS', 'success');
      props.deleteProperty('FUTU_MARKET_ERROR');
    } catch (ignored) {}
    return {ok:true,success:true,status:futuStatus_()};
  } catch (error) {
    props.setProperty('FUTU_MARKET_STATUS','failed');
    props.setProperty('FUTU_MARKET_ERROR','Market update failed; verify source and Sheet.');
    const reason = String(error.message || '');
    const known = ['Read-back mismatch','Rollback verification failed','Invalid market sheet schema','Incomplete rolling window'];
    throw new Error('Market update failed: ' + (known.includes(reason) ? reason : 'source or Sheet operation failed'));
  } finally { lock.releaseLock(); }
}

// Sheets may coerce ISO date strings to Date values; compare calendar dates.
function futuCanonicalSheetRows_(rows, timezone) {
  return rows.map(row => row.map((value, index) =>
    (index === 1 || index === 5) && value instanceof Date
      ? Utilities.formatDate(value, timezone, 'yyyy-MM-dd') : value));
}

function futuCommitRows_(rows) {
  if (!Array.isArray(rows) || rows.length !== 960) throw new Error('Incomplete rolling window');
  const expectedInstruments = Object.keys(FUTU_MARKET_SYMBOLS);
  const grouped = {};
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 7 || !expectedInstruments.includes(row[0]) || !/^\d{4}-\d{2}-\d{2}$/.test(row[1]) || Number.isNaN(Date.parse(row[1])) || new Date(row[1]).toISOString().slice(0, 10) !== row[1] || !Number.isFinite(row[2]) || row[2] <= 0 || row[3] !== 'price_ex_dividends' || row[4] !== 'https://open.futunn.com' || !/^\d{4}-\d{2}-\d{2}$/.test(row[5]) || row[6] !== 'FUTU_DISPLAY_RIGHTS_CONFIRMED') throw new Error('Invalid rolling observation');
    (grouped[row[0]] ||= []).push(row[1]);
  }
  let latestMonth;
  for (const id of expectedInstruments) {
    const dates = grouped[id] || [];
    if (dates.length !== 240) throw new Error('Incomplete rolling window');
    for (let i = 0; i < dates.length; i++) {
      if (i < dates.length - 1 && !dates[i].endsWith('-01')) throw new Error('Invalid monthly label');
      if (i) {
        const [py, pm] = dates[i - 1].slice(0, 7).split('-').map(Number);
        const [cy, cm] = dates[i].slice(0, 7).split('-').map(Number);
        if ((cy - py) * 12 + cm - pm !== 1) throw new Error('Duplicate or missing month');
      }
    }
    const month = dates.at(-1).slice(0, 7);
    if (latestMonth && latestMonth !== month) throw new Error('Inconsistent latest month');
    latestMonth = month;
  }
  const sheet = sheet_('Saving_Market_Monthly');
  const headers = ['instrument_id','observation_date','unadjusted_close','basis','source_url','verified_at','rights_reference'];
  if (JSON.stringify(sheet.getRange(1,1,1,7).getValues()[0]) !== JSON.stringify(headers) || sheet.getLastColumn() > 7) throw new Error('Invalid market sheet schema');
  const n = Math.max(rows.length, sheet.getLastRow()-1);
  if (sheet.getMaxRows() < n+1) sheet.insertRowsAfter(sheet.getMaxRows(),n+1-sheet.getMaxRows());
  const range = sheet.getRange(2,1,n,7);
  const previous = range.getValues();
  if (range.getFormulas().some(row => row.some(Boolean))) throw new Error('Market sheet contains formulas');
  const next = rows.concat(Array.from({length:n-rows.length},()=>Array(7).fill('')));
  try {
    range.setValues(next);
    SpreadsheetApp.flush();
    if (JSON.stringify(futuCanonicalSheetRows_(range.getValues(), sheet.getParent().getSpreadsheetTimeZone())) !== JSON.stringify(next)) throw new Error('Read-back mismatch');
  } catch (error) {
    range.setValues(previous);
    SpreadsheetApp.flush();
    if (JSON.stringify(futuCanonicalSheetRows_(range.getValues(), sheet.getParent().getSpreadsheetTimeZone())) !== JSON.stringify(futuCanonicalSheetRows_(previous, sheet.getParent().getSpreadsheetTimeZone()))) throw new Error('Rollback verification failed');
    throw error;
  }
}

function initializeFutuMarket() {
  console.log(JSON.stringify(futuUpdate_('initialize')));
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
