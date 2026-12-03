/** Futu REST quote adapter. Add this file alongside the complete Code.gs.
 * Nothing in this file installs triggers or writes market data by itself.
 */
const FUTU_MARKET_HOST = 'https://webapi.futunn.com';
const FUTU_MARKET_SYMBOLS = Object.freeze({ hsi: 'HK.800000', tracker2800: 'HK.02800', spy: 'US.SPY', qqq: 'US.QQQ' });

function futuSignedGet_(path, params) {
  const properties = PropertiesService.getScriptProperties();
  const apiKey = properties.getProperty('FUTU_API_KEY');
  const privateKey = properties.getProperty('FUTU_PRIVATE_KEY');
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
