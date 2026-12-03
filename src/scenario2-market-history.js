import { monthlyHistory } from './market-monthly.js';
import { normalizeMoneyValue } from './money.js';

// Static, reviewed Scenario 2 reference data. Customer runtime has no finance API dependency.
// Each series is a reviewed annual reference snapshot normalized to its first point = 100.
// 2800.HK is explicitly derived from published annual price-return percentages.
// They are educational references, not investable recommendations or forecasts.
export const SCENARIO2_MARKET_HISTORY = Object.freeze({
  hsi: Object.freeze({
    id: 'hsi',
    label: '香港 · 恒生指數',
    shortLabel: '恒生指數',
    kind: 'index',
    market: 'Hong Kong',
    rawDataType: 'annual index closing level',
    displayBasis: 'price index; dividends excluded',
    basis: 'price index; dividends excluded',
    primarySource: { name: 'Hang Seng Indexes Company', url: 'https://www.hsi.com.hk/eng/indexes/all-indexes/hs' },
    secondarySource: { name: 'DataCedar annual close table', url: 'https://datacedar.com/markets/hkex/hsi' },
    sourceName: 'Hang Seng Indexes Company',
    sourceUrl: 'https://www.hsi.com.hk/eng/indexes/all-indexes/hs',
    dataThroughDate: '2025-12-31',
    verifiedAt: '2026-10-13',
    observations: [
      ['2016', 22000.56], ['2017', 29919.15], ['2018', 25845.70],
      ['2019', 28189.75], ['2020', 27231.13], ['2021', 23397.67],
      ['2022', 19781.41], ['2023', 17047.40], ['2024', 20059.96],
      ['2025', 25630.55]
    ]
  }),
  sp500: Object.freeze({
    id: 'sp500',
    label: '美國 · S&P 500',
    shortLabel: 'S&P 500',
    kind: 'index',
    market: 'United States',
    rawDataType: 'annual index closing level',
    displayBasis: 'price index; dividends excluded',
    basis: 'price index; dividends excluded',
    primarySource: { name: 'FRED SP500 series sourced from S&P data', url: 'https://fred.stlouisfed.org/series/SP500' },
    secondarySource: { name: 'S&P Dow Jones Indices', url: 'https://www.spglobal.com/spdji/en/indices/equity/sp-500/' },
    sourceName: 'FRED SP500 series sourced from S&P data',
    sourceUrl: 'https://fred.stlouisfed.org/series/SP500',
    dataThroughDate: '2025-12-31',
    verifiedAt: '2026-10-13',
    observations: [
      ['2016', 2238.83], ['2017', 2673.61], ['2018', 2506.85],
      ['2019', 3230.78], ['2020', 3756.07], ['2021', 4766.18],
      ['2022', 3839.50], ['2023', 4769.83], ['2024', 5881.63],
      ['2025', 6845.50]
    ]
  }),
  tracker2800: Object.freeze({
    id: 'tracker2800',
    label: '香港代表例子 · 2800.HK',
    shortLabel: '2800.HK',
    kind: 'etf',
    market: 'Hong Kong',
    rawDataType: 'derived normalized cumulative series from annual price-return percentages',
    displayBasis: 'price return; distributions excluded',
    basis: 'normalized cumulative price-return series; 2016 baseline = 100; distributions excluded',
    primarySource: { name: 'POEMS annual price-return table for 2800', url: 'https://www.poems.com.sg/etf-screener/HKEX-2800/' },
    secondarySource: { name: 'Tracker Fund of Hong Kong fund information', url: 'https://www.trahk.com.hk/en-hk/trahk-fund/fund-information/' },
    sourceName: 'POEMS annual price-return table for 2800',
    sourceUrl: 'https://www.poems.com.sg/etf-screener/HKEX-2800/',
    dataThroughDate: '2025-12-31',
    verifiedAt: '2026-10-13',
    observations: [
      ['2016', 100], ['2017', 140.5234], ['2018', 125.8990],
      ['2019', 141.9186], ['2020', 141.2483], ['2021', 124.4261],
      ['2022', 109.6317], ['2023', 98.1942], ['2024', 119.8279],
      ['2025', 158.0168]
    ]
  }),
  qqq: Object.freeze({ id: 'qqq', label: '美國代表例子 · QQQ', shortLabel: 'QQQ', kind: 'etf', observations: [] }),
  spy: Object.freeze({
    id: 'spy',
    label: '美國代表例子 · SPY',
    shortLabel: 'SPY',
    kind: 'etf',
    market: 'United States',
    rawDataType: 'annual OHLC close field',
    displayBasis: 'unadjusted market close; distributions excluded',
    basis: 'unadjusted market close; distributions excluded',
    primarySource: { name: 'Kabutan US annual OHLC history for SPY', url: 'https://us.kabutan.jp/stocks/SPY/historical_prices/yearly' },
    secondarySource: { name: 'TradersUnion SPY annual price history', url: 'https://tradersunion.com/etfs/spy/price-history/' },
    sourceName: 'Kabutan US annual OHLC history for SPY',
    sourceUrl: 'https://us.kabutan.jp/stocks/SPY/historical_prices/yearly',
    instrumentSource: { name: 'State Street SPDR', url: 'https://www.ssga.com/us/en/intermediary/etfs/spdr-sp-500-etf-trust-spy' },
    dataThroughDate: '2025-12-31',
    verifiedAt: '2026-10-13',
    observations: [
      ['2016', 223.53], ['2017', 266.86], ['2018', 249.92],
      ['2019', 321.86], ['2020', 373.88], ['2021', 476.16],
      ['2022', 382.43], ['2023', 475.31], ['2024', 586.10],
      ['2025', 678.316]
    ]
  })
});


const MARKET_CACHE_KEY = 'ava-saving-market-history-v1';
let liveMonthlyHistory = {};

// Validate the complete response before replacing a known-good cached dataset.
export function validateMarketRows(rows, today = new Date()) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const monthLimit = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit' }).format(today);
  const todayDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit' }).format(today);
  const grouped = {};
  for (const row of rows) {
    const id = row?.instrument_id;
    const day = row?.observation_date;
    const verified = row?.verified_at;
    const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
    if (!Object.hasOwn(SCENARIO2_MARKET_HISTORY, id) || !validDate(day) || !validDate(verified) || day.slice(0, 7) >= monthLimit || verified < day || verified > todayDate || row.basis !== 'price_ex_dividends' || !Number.isFinite(Number(row.unadjusted_close)) || Number(row.unadjusted_close) <= 0 || !/^https:\/\//.test(row.source_url || '') || row.rights_verified !== true && !String(row.rights_reference || '').trim()) return null;
    (grouped[id] ||= []).push(row);
  }
  for (const rows of Object.values(grouped)) {
    rows.sort((a, b) => a.observation_date.localeCompare(b.observation_date));
    if (rows.length < 2 || new Set(rows.map(row => row.observation_date.slice(0, 7))).size !== rows.length || new Set(rows.map(row => row.source_url)).size !== 1) return null;
  }
  return grouped;
}

export function installMarketRows(rows, storage = globalThis.localStorage) {
  const candidate = validateMarketRows(rows);
  const required = ['hsi', 'tracker2800', 'spy', 'qqq'];
  if (!candidate || required.some(id => !candidate[id]) || Object.keys(candidate).length !== required.length) return false;
  const finalMonths = new Set(required.map(id => candidate[id].at(-1).observation_date.slice(0, 7)));
  if (finalMonths.size !== 1) return false;
  for (const id of required) {
    const observations = candidate[id];
    for (let index = 1; index < observations.length; index++) {
      const previous = observations[index - 1].observation_date.slice(0, 7).split('-').map(Number);
      const current = observations[index].observation_date.slice(0, 7).split('-').map(Number);
      if ((current[0] - previous[0]) * 12 + current[1] - previous[1] !== 1) return false;
    }
  }
  let cached = {};
  try { cached = validateMarketRows(JSON.parse(storage?.getItem(MARKET_CACHE_KEY) || '[]')) || {}; } catch { /* retain bundled data */ }
  const merged = {};
  for (const [id, series] of Object.entries(candidate)) {
    const previous = cached[id] || monthlyHistory[id] || [];
    if (previous.length && series.at(-1).observation_date < previous.at(-1).observation_date) return false;
    const candidateDates = new Set(series.map(row => row.observation_date.slice(0, 7)));
    const lastDate = series.at(-1).observation_date;
    const cutoff = `${Number(lastDate.slice(0, 4)) - 20}${lastDate.slice(4, 7)}`;
    if (previous.some(row => row.observation_date.slice(0, 7) > cutoff && !candidateDates.has(row.observation_date.slice(0, 7)))) return false;
    merged[id] = series;
  }
  try { storage?.setItem(MARKET_CACHE_KEY, JSON.stringify(Object.values(merged).flat())); } catch { /* memory-only fallback */ }
  liveMonthlyHistory = merged;
  return true;
}

export function restoreMarketRows(storage = globalThis.localStorage) {
  try { liveMonthlyHistory = validateMarketRows(JSON.parse(storage?.getItem(MARKET_CACHE_KEY) || '[]')) || {}; } catch { liveMonthlyHistory = {}; }
}

export function marketHistoryKeys({ stocks = false, etfs = false } = {}) {
  return [
    ...(stocks ? ['hsi'] : []),
    ...(etfs ? ['tracker2800', 'spy', 'qqq'] : [])
  ];
}

export function normalizedMarketSeries(key) {
  const annual = SCENARIO2_MARKET_HISTORY[key];
  const rows = liveMonthlyHistory[key] || monthlyHistory[key];
  const last = rows?.at(-1);
  const series = last ? {
    ...annual, frequency: 'monthly', basis: 'price change excluding dividends',
    rawDataType: 'unadjusted month-end close', displayBasis: 'price change; dividends excluded',
    primarySource: { name: new URL(last.source_url).hostname, url: last.source_url },
    sourceName: new URL(last.source_url).hostname, sourceUrl: last.source_url,
    dataThroughDate: last.observation_date, verifiedAt: last.verified_at,
    observations: rows.map(row => [row.observation_date, Number(row.unadjusted_close)])
  } : annual;
  if (!series) return null;
  const first = Number(series.observations[0]?.[1]);
  if (!Number.isFinite(first) || first <= 0) return null;
  const observations = series.observations
    .map(([year, value]) => ({ year, value: Number(value), normalized: Number(value) / first * 100 }))
    .filter(item => Number.isFinite(item.value) && Number.isFinite(item.normalized));
  return observations.length === series.observations.length ? { ...series, observations } : null;
}


export function simulateMarketHistory({ seriesKey, principal, startYear, endYear } = {}) {
  const amount = normalizeMoneyValue(principal);
  const series = normalizedMarketSeries(seriesKey);
  const start = series?.observations.find(item => item.year === String(startYear));
  const end = series?.observations.find(item => item.year === String(endYear));
  if (amount == null || amount <= 0) return { available: false, reason: 'principal' };
  if (!start || !end || end.year <= start.year) return { available: false, reason: 'years' };
  const historicalChange = end.normalized / start.normalized;
  if (!Number.isFinite(historicalChange)) return { available: false, reason: 'data' };
  const simulatedValue = amount * historicalChange;
  return {
    available: true,
    seriesKey,
    startYear: start.year,
    endYear: end.year,
    principal: amount,
    startValue: start.value,
    endValue: end.value,
    historicalChange,
    simulatedValue,
    profitLoss: simulatedValue - amount,
    returnPercent: (historicalChange - 1) * 100,
    displayBasis: series.displayBasis,
    dataThroughDate: series.dataThroughDate,
    verifiedAt: series.verifiedAt
  };
}

// Quarter closes plus latest completed month; monthly observations remain available for simulation.
export function marketChartObservations(series) {
  const rows = series?.observations || [];
  if (series?.frequency !== 'monthly') return rows;
  return rows.filter((row, i) => ['03','06','09','12'].includes(row.year.slice(5,7)) || i === rows.length - 1);
}
