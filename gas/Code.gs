/**
 * 5PAY Saving Official GAS Web App.
 *
 * This is the source-controlled Saving backend. Configure the deployment with
 * AVA_PLATFORM_ADMIN_ENDPOINT (the AVA Platform GAS Web App URL). No Saving
 * password or Google-account allowlist is used here.
 */
const APP_ID = '5pay';
const PLATFORM_ENDPOINT_PROPERTY = 'AVA_PLATFORM_ADMIN_ENDPOINT';
const BOOTSTRAP_CACHE_KEY = 'saving_bootstrap_v1';
const RETURN_SHEETS = ['自動滾存', '8年領取', '15年領取', '20年領取', '25年領取', '30年領取'];
const WRITE_DOMAINS = ['flow', 'page_content', 'routing', 'current_methods', 'withdrawal_strategies', 'customer_view', 'journey'];
const SHEETS = Object.freeze({
  flow: 'Saving_Flow', page_content: 'Saving_Page_Content', routing: 'Saving_Routing',
  current_methods: 'Saving_Current_Methods', withdrawal_strategies: 'Saving_Withdrawal_Strategies',
  customer_view: 'Saving_Customer_View', journey: '旅程呈現', system: 'Saving_System'
});
const SCHEMAS = Object.freeze({
  flow: ['page_id','order','page_type','title','subtitle','enabled','skippable'],
  page_content: ['content_id','page_id','content_type','order','headline','subtext','action_key','enabled'],
  routing: ['route_id','method_key','reason_key','visualization_type','next_page','enabled'],
  current_methods: ['method_key','display_name','model_type','assumption_source','future_rule','visual_title','enabled'],
  withdrawal_strategies: ['strategy_code','display_name','start_year','withdraw_rate','sheet_name','enabled','sort_order'],
  customer_view: ['block_id','order','block_type','title','subtitle','enabled'],
  journey: ['record_id','page_number','page_id','subject','content','condition','image_ref','sort_order','next_page','enabled']
});
const STRATEGY_SHEETS = Object.freeze({
  none: '自動滾存', withdraw7_from8: '8年領取', withdraw12_from15: '15年領取',
  withdraw18_from20: '20年領取', withdraw23_from25: '25年領取', withdraw29_from30: '30年領取'
});

function json_(value) { return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON); }
function fail_(message) { throw new Error(message); }

function doGet(e) {
  try {
    const action = String(e.parameter.action || '');
    if (action === 'bootstrap') return json_({ ok: true, data: readBootstrap_() });
    if (action === 'market_history') return json_({ ok: true, data: readMarketHistory_() });
    if (action === 'content') return json_({ ok: true, data: readContent_() });
    if (action === 'returns') return json_({ ok: true, data: readReturnTables_() });
    if (action === 'return') return json_({ ok: true, data: readReturnSheet_(getReturnSheetFromStrategy_(e.parameter.strategy)) });
    if (action === 'version' || action === 'checkVersion') return json_({ ok: true, data: getVersionInfo_(), revision: officialRevision_() });
    return json_({ ok: false, error: 'Unsupported action' });
  } catch (error) { return json_({ ok: false, error: error.message }); }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    if (body.action === 'exchangeAdminSession') return json_(exchangeAdminSession_(body));
    if (body.action === 'market_admin') return json_(futuAdminRequest_(body));
    if (body.action === 'publish_content') return json_(publishContentRequest_(body));
    return json_({ success: false, ok: false, error: 'Unsupported action' });
  } catch (error) { return json_({ success: false, ok: false, error: error.message }); }
}

function exchangeAdminSession_(body) {
  ['launchTicket','launchNonce','browserProof','appId'].forEach(key => { if (typeof body[key] !== 'string' || !body[key] || body[key].length > 200) fail_('Invalid Admin launch request'); });
  if (body.appId !== APP_ID) fail_('Invalid App ID');
  const result = platformRequest_({ action: 'exchangeAdminSession', launchTicket: body.launchTicket, launchNonce: body.launchNonce, browserProof: body.browserProof, appId: APP_ID });
  const expiry = Date.parse(result.expiresAt || '');
  if (result.success !== true || result.appId !== APP_ID || !result.adminSessionProof || result.contract !== 'ava-admin-session-v1' || !Number.isFinite(expiry) || expiry <= Date.now()) fail_('Admin launch denied');
  return { success: true, ok: true, appId: APP_ID, adminSessionProof: String(result.adminSessionProof), expiresAt: result.expiresAt, contract: result.contract };
}

function verifyAdminSession_(adminSessionProof, operation) {
  if (typeof adminSessionProof !== 'string' || !adminSessionProof) fail_('Admin session proof is required');
  if (typeof operation !== 'string' || !/^5pay:official-write:[a-z0-9_-]+$/.test(operation)) fail_('Invalid Official operation');
  const result = platformRequest_({ action: 'verifyAdminSession', adminSessionProof, appId: APP_ID, operation });
  const expiry = Date.parse(result.expiresAt || '');
  if (result.success !== true || result.appId !== APP_ID || result.operation !== operation || result.contract !== 'ava-admin-session-v1' || !Number.isFinite(expiry) || expiry <= Date.now()) fail_('Invalid or expired Admin authorization');
  return result;
}

function platformRequest_(body) {
  const endpoint = PropertiesService.getScriptProperties().getProperty(PLATFORM_ENDPOINT_PROPERTY);
  if (!endpoint) fail_('AVA Platform Admin endpoint is not configured');
  const response = UrlFetchApp.fetch(endpoint, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(body), muteHttpExceptions: true });
  let result;
  try { result = JSON.parse(response.getContentText() || '{}'); } catch (_) { fail_('Invalid AVA Platform Admin response'); }
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300 || result.success !== true) fail_(result.error || 'AVA Platform Admin request failed');
  return result;
}

function publishContentRequest_(body) {
  if (!body || body.appId !== APP_ID) fail_('Invalid App ID');
  const validated = validatePublish_(body.data);
  const expectedVersion = String(body.expectedVersion || '');
  if (!expectedVersion) fail_('Expected version is required');
  validated.forEach(item => verifyAdminSession_(body.adminSessionProof, APP_ID + ':official-write:' + item.domain));
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  const snapshots = [];
  try {
    validatePublishTargets_(validated);
    if (expectedVersion !== getExpectedVersion_()) fail_('Stale Official data version');
    validated.forEach(item => snapshots.push(snapshotSheet_(SHEETS[item.domain])));
    const systemSnapshot = snapshotSheet_(SHEETS.system); snapshots.push(systemSnapshot);
    validated.forEach(item => writeObjectsToSheet_(item.domain, item.rows));
    const metadataUpdate = updateLastUpdated_();
    validateReadAfterWrite_(validated);
    CacheService.getScriptCache().remove(BOOTSTRAP_CACHE_KEY);
    const revision = officialRevision_();
    return {
      success: true,
      ok: true,
      appId: APP_ID,
      operation: APP_ID + ':official-write:configuration',
      published: validated.map(item => item.domain),
      data: readOfficialSnapshot_(),
      revision,
      persisted: true,
      read_after_write: true,
      data_version: getDataVersion_(),
      last_updated: metadataUpdate.value,
      server_metadata: { last_updated_persisted: metadataUpdate.persisted }
    };
  } catch (error) {
    snapshots.reverse().forEach(snapshot => { try { restoreSnapshot_(snapshot); } catch (_) {} });
    throw error;
  } finally { lock.releaseLock(); }
}

function validatePublish_(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail_('Publish data is required');
  const keys = Object.keys(body);
  keys.forEach(key => { if (!WRITE_DOMAINS.includes(key)) fail_(`Unknown publish domain: ${key}`); });
  if (!keys.length) fail_('At least one Official domain is required');
  return keys.map(domain => ({ domain, rows: validateRows_(domain, body[domain]) }));
}

function validateRows_(domain, rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 1000) fail_(`Invalid ${domain} rows`);
  const fields = SCHEMAS[domain], seen = {};
  return rows.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) fail_(`Invalid ${domain} row ${index + 1}`);
    Object.keys(row).forEach(key => { if (!fields.includes(key)) fail_(`Protected or unknown ${domain}.${key}`); });
    fields.forEach(key => { if (!Object.prototype.hasOwnProperty.call(row, key)) fail_(`Missing ${domain}.${key} at row ${index + 1}`); });
    const copy = {};
    fields.forEach(key => { if (Object.prototype.hasOwnProperty.call(row, key)) copy[key] = row[key]; });
    validateDomainRow_(domain, copy, index);
    const identity = copy[identityField_(domain)];
    if (identity) { if (seen[identity]) fail_(`Duplicate ${domain} identity`); seen[identity] = true; }
    return copy;
  });
}

function identityField_(domain) {
  return ({
    flow: 'page_id',
    page_content: 'content_id',
    routing: 'route_id',
    current_methods: 'method_key',
    withdrawal_strategies: 'strategy_code',
    customer_view: 'block_id',
    journey: 'record_id'
  })[domain] || '';
}

function validatePublishTargets_(validated) {
  validated.forEach(item => {
    const sheet = sheet_(SHEETS[item.domain]), lastColumn = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(String), allowed = SCHEMAS[item.domain];
    headers.forEach(header => { if (!allowed.includes(header)) fail_('Unexpected ' + item.domain + ' Sheet header: ' + header); });
    if (headers.length !== allowed.length || item.rows.length + 1 > sheet.getMaxRows()) fail_('Invalid ' + item.domain + ' Sheet capacity or schema');
  });
}

function validateDomainRow_(domain, row, index) {
  const text = (key, required, max) => { if (required && (typeof row[key] !== 'string' || !row[key].trim())) fail_(`Invalid ${domain}.${key} at row ${index + 1}`); if (row[key] !== undefined && (typeof row[key] !== 'string' || row[key].length > max)) fail_(`Invalid ${domain}.${key} at row ${index + 1}`); };
  const bool = key => { if (typeof row[key] !== 'boolean') fail_(`Invalid ${domain}.${key} at row ${index + 1}`); };
  const integer = (key, min) => { if (!Number.isInteger(row[key]) || row[key] < min) fail_(`Invalid ${domain}.${key} at row ${index + 1}`); };
  if (domain === 'flow') { text('page_id', true, 20); text('page_type', true, 40); text('title', true, 500); text('subtitle', false, 1000); integer('order', 1); bool('enabled'); bool('skippable'); }
  if (domain === 'page_content') { text('content_id', true, 40); text('page_id', true, 20); text('content_type', true, 60); text('headline', true, 500); text('subtext', false, 1000); text('action_key', false, 100); integer('order', 1); bool('enabled'); }
  if (domain === 'routing') { text('route_id', true, 40); text('method_key', true, 100); text('reason_key', true, 100); text('visualization_type', true, 100); text('next_page', true, 20); bool('enabled'); }
  if (domain === 'current_methods') { text('method_key', true, 100); text('display_name', true, 200); text('model_type', true, 100); text('assumption_source', false, 100); text('future_rule', false, 100); text('visual_title', false, 500); bool('enabled'); }
  if (domain === 'journey') { text('record_id', true, 80); text('page_id', true, 20); text('subject', false, 500); text('content', false, 1000); text('condition', false, 200); text('image_ref', false, 200); text('next_page', false, 20); integer('page_number', 1); integer('sort_order', 1); bool('enabled'); }
  if (domain === 'customer_view') { text('block_id', true, 40); text('block_type', true, 100); text('title', true, 500); text('subtitle', false, 1000); integer('order', 1); bool('enabled'); }
  if (domain === 'withdrawal_strategies') {
    text('strategy_code', true, 100); text('display_name', true, 200); text('sheet_name', true, 40); integer('sort_order', 1); bool('enabled');
    if (!Object.prototype.hasOwnProperty.call(STRATEGY_SHEETS, row.strategy_code) || STRATEGY_SHEETS[row.strategy_code] !== row.sheet_name || !RETURN_SHEETS.includes(row.sheet_name)) fail_(`Invalid protected strategy mapping at row ${index + 1}`);
    if (!(row.start_year === '' || Number.isInteger(row.start_year))) fail_(`Invalid withdrawal start_year at row ${index + 1}`);
    if (typeof row.withdraw_rate !== 'number' || !isFinite(row.withdraw_rate) || row.withdraw_rate < 0 || row.withdraw_rate > 1) fail_(`Invalid withdrawal rate at row ${index + 1}`);
  }
}

function writeObjectsToSheet_(domain, rows) {
  const sheet = sheet_(SHEETS[domain]), headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String), values = rows.map(row => headers.map(header => row[header] === undefined ? '' : row[header]));
  if (headers.length !== SCHEMAS[domain].length || values.length + 1 > sheet.getMaxRows()) fail_('Destination capacity is insufficient');
  if (values.length) sheet.getRange(2, 1, values.length, headers.length).setValues(values);
  const oldRows = Math.max(0, sheet.getLastRow() - 1 - values.length);
  if (oldRows) sheet.getRange(values.length + 2, 1, oldRows, headers.length).clearContent();
}

function validateReadAfterWrite_(validated) {
  validated.forEach(item => {
    const actual = rows_(SHEETS[item.domain]).slice(0, item.rows.length);
    const expected = item.rows.map(row => Object.fromEntries(SCHEMAS[item.domain].map(key => [key, row[key]])));
    if (JSON.stringify(actual.map(row => Object.fromEntries(SCHEMAS[item.domain].map(key => [key, row[key]])))) !== JSON.stringify(expected)) fail_('Read-after-write verification failed for ' + item.domain);
  });
  return true;
}

function snapshotSheet_(name) {
  const sheet = sheet_(name), range = sheet.getDataRange();
  return { name, values: range.getValues(), formulas: range.getFormulas() };
}

function restoreSnapshot_(snapshot) {
  const sheet = sheet_(snapshot.name), rows = snapshot.values.length, cols = rows ? snapshot.values[0].length : 1;
  sheet.getDataRange().clearContent();
  if (!rows) return;
  const range = sheet.getRange(1, 1, rows, cols); range.setValues(snapshot.values);
  snapshot.formulas.forEach((row, r) => row.forEach((formula, c) => { if (formula) sheet.getRange(r + 1, c + 1).setFormula(formula); }));
}

// Stable internal keys keep older deployments compatible during migration.
const CHINESE_SHEET_NAMES = Object.freeze({
  Saving_Flow: '銷售流程', Saving_Page_Content: '頁面內容', Saving_Routing: '流程路由',
  Saving_Current_Methods: '現有理財方法', Saving_Withdrawal_Strategies: '領取安排',
  Saving_Customer_View: '客戶總結', Saving_System: '系統設定',
  Saving_Market_Monthly: '每月市場數據'
});
function sheet_(name) {
  const book = SpreadsheetApp.getActive(), translated = CHINESE_SHEET_NAMES[name];
  const oldSheet = book.getSheetByName(name), newSheet = translated && book.getSheetByName(translated);
  if (oldSheet && newSheet) fail_('Ambiguous Sheet: ' + name);
  const sheet = newSheet || oldSheet;
  if (!sheet) fail_('Missing Sheet: ' + name);
  return sheet;
}
// Run manually in the bound Apps Script editor after deploying this source.
// Rename in place to preserve sheet IDs, formulas and data. No web endpoint exposes this operation.
function renameSavingSheetsToChinese() {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  const book = SpreadsheetApp.getActive(), changed = [];
  try {
    const pairs = Object.entries(CHINESE_SHEET_NAMES);
    pairs.forEach(([oldName, newName]) => {
      const oldSheet = book.getSheetByName(oldName), newSheet = book.getSheetByName(newName);
      if (oldSheet && newSheet) fail_('Both Sheet names exist: ' + oldName + ' / ' + newName);
      if (!oldSheet && !newSheet) fail_('Missing Sheet: ' + oldName);
    });
    pairs.forEach(([oldName, newName]) => {
      const sheet = book.getSheetByName(oldName);
      if (sheet) { sheet.setName(newName); changed.push([sheet, oldName]); }
    });
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove(BOOTSTRAP_CACHE_KEY);
    return changed.map(([sheet, oldName]) => oldName + ' → ' + sheet.getName());
  } catch (error) {
    changed.reverse().forEach(([sheet, oldName]) => { try { sheet.setName(oldName); } catch (_) {} });
    throw error;
  } finally { lock.releaseLock(); }
}
function rows_(name) { const sheet = sheet_(name), values = sheet.getDataRange().getValues(); if (!values.length) return []; const headers = values.shift().map(String); return values.filter(row => row.some(value => value !== '')).map(row => Object.fromEntries(headers.map((key, index) => [key, row[index]]))); }
function optionalRows_(name) { const book = SpreadsheetApp.getActive(), translated = CHINESE_SHEET_NAMES[name]; return (book.getSheetByName(name) || (translated && book.getSheetByName(translated))) ? rows_(name) : []; }
function readContent_() { return { journey: optionalRows_(SHEETS.journey), flow: rows_(SHEETS.flow), page_content: rows_(SHEETS.page_content), routing: rows_(SHEETS.routing), current_methods: rows_(SHEETS.current_methods), withdrawal_strategies: rows_(SHEETS.withdrawal_strategies), customer_view: rows_(SHEETS.customer_view) }; }
function normalizeNumber_(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') { const number = Number(value.replace(/,/g, '').trim()); return Number.isFinite(number) ? number : null; }
  return null;
}
function normalizePercent_(value) {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string' && value.trim().endsWith('%')) { const number = normalizeNumber_(value.trim().slice(0, -1)); return number === null ? 0 : number / 100; }
  const number = normalizeNumber_(value); return number === null ? 0 : number;
}
function readReturnSheet_(sheetName) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName); if (!sheet) fail_(`Missing return Sheet: ${sheetName}`);
  const values = sheet.getDataRange().getValues(); values.shift();
  return values.map(row => ({ policy_year: normalizeNumber_(row[0]), withdrawal_rate: normalizePercent_(row[1]), multiplier: normalizeNumber_(row[2]) })).filter(row => row.policy_year !== null);
}
function getReturnSheetFromStrategy_(strategy) { const strategyCode = String(strategy || ''), mapping = rows_(SHEETS.withdrawal_strategies).find(row => String(row.strategy_code) === strategyCode); if (!mapping || !RETURN_SHEETS.includes(String(mapping.sheet_name))) fail_('Unknown Saving withdrawal strategy'); return String(mapping.sheet_name); }
function readReturnTables_() { return Object.fromEntries(RETURN_SHEETS.map(name => [name, readReturnSheet_(name)])); }
function systemMetadata_() {
  const sheet = sheet_(SHEETS.system), values = sheet.getDataRange().getValues();
  if (!values.length) return { valid: false, data: {}, keyIndex: -1, valueIndex: -1, lastUpdatedRow: -1 };
  const headers = values.shift().map(String), keyIndex = headers.indexOf('key'), valueIndex = headers.indexOf('value');
  if (keyIndex < 0 || valueIndex < 0) return { valid: false, data: {}, keyIndex, valueIndex, lastUpdatedRow: -1 };
  const data = {}, lastUpdatedRow = values.findIndex(row => String(row[keyIndex]).trim() === 'last_updated');
  values.forEach(row => { const key = String(row[keyIndex] || '').trim(); if (key) data[key] = row[valueIndex]; });
  return { valid: true, data, keyIndex, valueIndex, lastUpdatedRow };
}
function getSystemData_() { return systemMetadata_().data; }
function versionValue_(value) { return value instanceof Date ? value.toISOString() : String(value || ''); }
function getDataVersion_() { const system = getSystemData_(); return versionValue_(system.data_version || system.module_version || system.schema_version || system.last_updated); }
function readOfficialSnapshot_() { const content = readContent_(); return { system: getSystemData_(), journey: content.journey, flow: content.flow, page_content: content.page_content, routing: content.routing, current_methods: content.current_methods, withdrawal_strategies: content.withdrawal_strategies, customer_view: content.customer_view, return_tables: readReturnTables_() }; }
function officialRevision_() { const canonical = JSON.stringify(readOfficialSnapshot_()); return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, canonical).map(byte => (byte + 256).toString(16).slice(-2)).join(''); }
function getExpectedVersion_() { return officialRevision_(); }
function getVersionInfo_() { const system = getSystemData_(); return { module_name: system.module_name || 'Saving', module_version: versionValue_(system.module_version), schema_version: versionValue_(system.schema_version), data_version: versionValue_(system.data_version), last_updated: versionValue_(system.last_updated), revision: officialRevision_() }; }
function readBootstrap_() { const snapshot = readOfficialSnapshot_(); return { ...snapshot, revision: officialRevision_() }; }
function updateLastUpdated_() {
  const metadata = systemMetadata_();
  if (!metadata.valid || metadata.lastUpdatedRow < 0) return { persisted: false, value: '' };
  const sheet = sheet_(SHEETS.system), value = new Date();
  sheet.getRange(metadata.lastUpdatedRow + 2, metadata.valueIndex + 1).setValue(value);
  return { persisted: true, value: value.toISOString() };
}

// Publicly readable observations only. This endpoint never writes to the Sheet.
function readMarketHistory_() {
  const sheet = sheet_('Saving_Market_Monthly');
  const values = sheet.getDataRange().getValues();
  if (!values.length) return { rows: [] };
  const headers = values.shift().map(String);
  const required = ['instrument_id', 'observation_date', 'unadjusted_close', 'basis', 'source_url', 'verified_at', 'rights_reference'];
  if (!required.every(key => headers.includes(key))) fail_('Invalid market history schema');
  const rows = values.filter(row => row.some(value => value !== '')).map(row => {
    const record = Object.fromEntries(headers.map((key, index) => [key, row[index]]));
    for (const key of ['observation_date', 'verified_at']) {
      if (record[key] instanceof Date) record[key] = Utilities.formatDate(record[key], 'Asia/Hong_Kong', 'yyyy-MM-dd');
    }
    const publicRecord = Object.fromEntries(required.filter(key => key !== 'rights_reference').map(key => [key, record[key]]));
    // Public responses contain only the source origin, never URL query strings or credentials.
    const source = String(record.source_url || '').match(/^https:\/\/([A-Za-z0-9.-]+)(?::443)?(?:[/?#]|$)/);
    publicRecord.source_url = source ? `https://${source[1]}` : '';
    publicRecord.rights_verified = Boolean(String(record.rights_reference || '').trim());
    return publicRecord;
  });
  return { rows };
}

// Run manually in the bound editor after reviewing the V1.17 journey.
// Changes only the existing journey tab. No web action exposes this migration.
function migrateSavingJourneyV117() {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  let snapshot;
  try {
    const sheet = sheet_(SHEETS.journey);
    const values = sheet.getDataRange().getValues(), headers = values[0].map(String);
    const col = name => { const i = headers.indexOf(name); if (i < 0) fail_('Missing journey column: ' + name); return i; };
    const id = col('record_id'), page = col('page_id'), num = col('page_number');
    const subject = col('subject'), content = col('content'), next = col('next_page');
    const order = col('sort_order'), enabled = col('enabled'), condition = col('condition');
    const records = new Map();
    values.slice(1).forEach((row, i) => {
      const key = String(row[id] || ''); if (!key) return;
      if (records.has(key)) fail_('Duplicate journey record: ' + key);
      records.set(key, i + 1);
    });
    const changes = [
      ['page09','P7',9,'結合新增方法帶來的效果','了解具體運作','P6'],
      ['page10','P6',10,'透過持續累積，讓資產增長更接近你的目標','你期望要到達的目標','P5'],
      ['page11','P5',11,'多期儲蓄及整體效果','持續進行及累積，可帶來預想不到的效果！','P12']
    ];
    if (records.has('page12')) {
      if (String(values[records.get('page12')][page]) !== 'P12') fail_('Conflicting page12');
      return 'V1.17 journey already present; review existing records.';
    }
    changes.forEach(([key, pid, n, oldTitle]) => {
      const row = values[records.get(key)];
      if (!row || String(row[page]) !== pid || String(row[subject]) !== oldTitle)
        fail_('Journey was customized or differs from baseline: ' + key);
    });
    snapshot = snapshotSheet_(SHEETS.journey);
    changes.forEach(([key, pid, n, oldTitle, title, destination]) => {
      const r = records.get(key) + 1;
      sheet.getRange(r, subject + 1).setValue(title);
      sheet.getRange(r, content + 1).setValue('');
      sheet.getRange(r, next + 1).setValue(destination);
    });
    records.forEach((r, key) => {
      if (!key.startsWith('p09-')) return;
      sheet.getRange(r + 1, page + 1).setValue('P6');
      sheet.getRange(r + 1, num + 1).setValue(10);
      if (key === 'p09-target' && String(values[r][subject]) === '你預期想要的效果')
        sheet.getRange(r + 1, subject + 1).setValue('你期望要到達的目標');
    });
    const newRow = headers.map(() => '');
    newRow[id] = 'page12'; newRow[num] = 12; newRow[page] = 'P12';
    newRow[subject] = '持續累積，享利複利成果'; newRow[condition] = '全部';
    newRow[order] = Math.max(...values.slice(1).map(row => Number(row[order]) || 0)) + 1;
    newRow[enabled] = true;
    sheet.getRange(values.length + 1, 1, 1, headers.length).setValues([newRow]);
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove(BOOTSTRAP_CACHE_KEY);
    return 'V1.17 journey updated. Verify page09–page12 in Admin.';
  } catch (error) {
    if (snapshot) restoreSnapshot_(snapshot);
    throw error;
  } finally { lock.releaseLock(); }
}
