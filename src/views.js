import { activeSavingPhases, calculateBankProjection, calculateExistingResourceProjection, calculateOfficial, calculateFairPrincipalComparison, calculateSavingPortfolio, currentInstrumentSummary, currentPath, supportedYears, phaseStrategyChoices, withdrawalPortfolio } from './calculation.js';
import { ageAtPolicyYear, effectiveAnnualContribution, getCustomerAge, selectedPurposes } from './state.js';
import { compareAtYear, compareIndependent, independentSelections, existingFixedValue, customerSummaryTimeline, customerSummarySnapshot, customerSummaryCodes, customerSummarySelectedYear, customerSummaryPickerYears } from './v150-comparison.js';
import { MEDIA_TYPES, mediaCanRender, mediaFallbackLabel, normalizeMediaList } from './media.js';
import { INVESTMENT_TOOLS, SCENARIO_GOALS } from './scenario-flow.js';
import { formatMoneyInput, normalizeMoneyValue } from './money.js';
import { MINDSETS } from './scenario-flow.js';
import { SCENARIO2_MARKET_HISTORY, marketHistoryKeys, normalizedMarketSeries, simulateMarketHistory, marketChartObservations } from './scenario2-market-history.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const savingPlanText = value => esc(value).replaceAll('Saving Plan', '<strong class="saving-plan-name">Saving Plan</strong>');
export function formatCustomerMoney(value) { const parsed = normalizeMoneyValue(value); return parsed == null ? '—' : `HK$ ${Math.round(parsed).toLocaleString('en-US')}`; }
const money = formatCustomerMoney;
const inputMoney = value => formatMoneyInput(value);
const pct = value => `${(Number(value) * 100).toFixed(Number(value) % 0.01 ? 1 : 0)}%`;
function growthAbovePrincipal(total, principal) {
  const value = normalizeMoneyValue(total);
  const base = normalizeMoneyValue(principal);
  return value == null || base == null ? null : value - base;
}
function comparisonRows({ existingLabel, existingValue, annualArrangement, growth, total, annualLabel = '每年安排' }) {
  return `<div class='comparison-detail'><span>${existingLabel}</span><strong>${existingValue == null ? '—' : money(existingValue)}</strong></div><div class='comparison-detail'><span>${annualLabel}</span><strong>${annualArrangement == null ? '—' : money(annualArrangement)}</strong></div><div class='comparison-detail'><span>累積增長</span><strong>${growth == null ? '—' : money(growth)}</strong></div><div class='comparison-card-total'><span>總額</span><strong>${total == null ? '—' : money(total)}</strong></div>`;
}
function detailRow(label, value) {
  return `<div class="comparison-detail"><span>${esc(label)}</span><strong>${value == null ? '—' : money(value)}</strong></div>`;
}
function expandableBreakdown(id, content) {
  return `<details class="calculation-breakdown" data-breakdown="${id}"><summary><span class="breakdown-open">查看計算明細</span><span class="breakdown-close">收起計算明細</span></summary><div class="breakdown-content">${content}</div></details>`;
}
function bankBreakdown(fair, resource, existing, rate, year) {
  if (!fair?.bank || !fair.annualContribution) return '<p>輸入每年安排後可查看計算。</p>';
  const growth = resource ? (resource.available ? resource.growth : null) : fair.bankGrowth;
  const total = resource ? (resource.available ? resource.value : null) : fair.bankTotal;
  const rateText = rate == null || rate === '' ? '未輸入，按沒有利息計算' : `${esc(rate)}%`;
  return `${detailRow('原有存款', existing)}${detailRow('每年安排', fair.annualContribution)}<p>第 ${esc(year)} 年：每年安排 × ${esc(year)} 年</p>${detailRow('累積安排本金', fair.bankAnnualPrincipal)}${detailRow('合計本金', fair.bankPrincipal)}<p>存款年息：${rateText}；原有存款按年計息，每年安排於年末存入。</p>${detailRow('累積增長', growth)}${detailRow('總額', total)}`;
}
function savingBreakdown(fair, existing, rate, year) {
  if (!fair?.bank || !fair.annualContribution) return '<p>輸入每年安排後可查看計算。</p>';
  const rateText = rate == null || rate === '' ? '未輸入，按沒有利息計算' : `${esc(rate)}%`;
  return `${detailRow('原有存款', existing)}${detailRow('每年安排', fair.annualContribution)}<p>第 ${esc(year)} 年</p>${detailRow('首 5 年複利儲蓄安排', fair.savingContributionPrincipal)}${detailRow('第 6 年起存入銀行的安排', fair.savingBankPrincipal - fair.existingPrincipal)}${detailRow('累積投入本金', fair.savingPrincipal)}<p>銀行存款年息：${rateText}；每年安排於年末存入。</p>${detailRow('銀行本金', fair.savingBankPrincipal)}${detailRow('銀行利息', fair.savingBankValue - fair.savingBankPrincipal)}${detailRow('銀行部分合計', fair.savingBankValue)}${detailRow('官方複利儲蓄價值', fair.savingPlanValue)}${fair.savingPlanValue == null ? '<p>這個年份沒有可用的官方價值，未能計算總額及增長。</p>' : ''}${detailRow('累積增長', fair.savingGrowth)}${detailRow('總額：銀行部分＋官方價值', fair.savingTotal)}`;
}
function portfolioBreakdown(saving, year) {
  const phases = saving.phases || [];
  const phaseRows = phases.map(phase => `<p>${esc(phase.label)}：${phase.started ? `第 ${esc(phase.localPolicyYear)} 年` : '尚未開始'}；每年安排 ${money(phase.annualContribution)}；${phase.available ? `官方價值 ${money(phase.futureValue)}` : '官方價值暫不可用'}</p>`).join('');
  const knownPrincipal = phases.filter(phase => phase.started && phase.available).reduce((sum, phase) => sum + phase.annualContribution * Math.min(5, phase.localPolicyYear), 0);
  return `<p>第 ${esc(year)} 年；各期首 5 年安排投入複利儲蓄。</p>${phaseRows}${detailRow('已知期數的累積投入', saving.available ? knownPrincipal : null)}${detailRow('已知期數的官方價值合計', saving.available ? saving.futureValue : null)}${detailRow('已知期數的增長', saving.available ? saving.futureValue - knownPrincipal : null)}${saving.unavailablePhaseCount ? '<p>部分期數未有官方價值；合計只包括已知期數。</p>' : ''}${detailRow('顯示總額', saving.available ? saving.futureValue : null)}`;
}
function instrumentP4Card({ method, methodName, current, resource, fair, selectedYear, existingDeposit, cashRate }) {
  const isBond = method === 'bond';
  const instrumentLabel = isBond ? '債券' : '定期存款';
  const amountLabel = isBond ? '債券金額' : '定期金額';
  const termLabel = isBond ? '距離到期' : '年期';
  const fairRows = fair
    ? comparisonRows({ existingLabel: '現有存款', existingValue: fair.bankExistingPrincipal, annualArrangement: fair.bankAnnualPrincipal, growth: resource.available ? resource.growth : null, total: resource.available ? resource.value : null })
    : comparisonRows({ existingLabel: '現有存款', existingValue: null, annualArrangement: null, growth: null, total: null });
  const resourceRate = resource.rate == null ? '未輸入' : `${(resource.rate * 100).toLocaleString('zh-HK')}%`;
  const instrumentSection = current.details.length
    ? `<div class='instrument-p4-section resource-section'><span class='card-kicker'>今期${instrumentLabel}</span>${current.details.map((item, index) => {
      const detailLabel = current.details.length > 1 ? `第${index + 1}筆${instrumentLabel}` : instrumentLabel;
      const growth = item.value - item.principal;
      return `<div class='instrument-p4-detail'><strong>${detailLabel}</strong><div class='comparison-detail'><span>${amountLabel}</span><strong>${money(item.principal)}</strong></div><div class='comparison-detail'><span>${termLabel}</span><strong>${item.termYears}年</strong></div><div class='comparison-detail'><span>年息</span><strong>${pct(item.annualRate)}</strong></div><div class='comparison-detail'><span>今期累積增長</span><strong>${money(growth)}</strong></div><div class='comparison-card-total'><span>今期到期金額</span><strong>${money(item.value)}</strong></div></div>`;
    }).join('')}</div>`
    : `<div class='instrument-p4-section resource-section'><span class='card-kicker'>今期${instrumentLabel}</span><p class='calculation-note'>尚未輸入${instrumentLabel}資料。</p></div>`;
  return `<div class='resource-card resource-card--current p4-comparison-card p4-instrument-card'><span class='card-kicker'>現有方法 · ${esc(methodName)}</span>${fairRows}${expandableBreakdown('current', bankBreakdown(fair, resource, existingDeposit, cashRate, selectedYear))}<small>現有存款安排按第${selectedYear}年計算，存款利息 ${resourceRate}；上列本金分配用於同一時間點比較。</small>${instrumentSection}<small>今期到期金額可以計到；到期之後下一期息率同條件，就要到時先知道。</small></div>`;
}
const pageContent = (official, pageId) => official?.page_content?.filter(item => item.page_id === pageId) || [];
const journeyRecord = (official, id) => (official?.journey || []).find(row => row.record_id === id && row.enabled !== false);
// Supported conditions are intentionally limited to the current journey choices.
const rawJourneyRecord = (official, id) => (official?.journey || []).find(row => row.record_id === id);
const journeyVisible = (official, id) => rawJourneyRecord(official, id)?.enabled !== false;
function journeyCondition(row, selected, allowed, fallback) {
  const condition = String(row?.condition || '').trim();
  if (condition === '全部') return true;
  const match = /^選擇\s+([a-z_]+)$/.exec(condition);
  const key = match && allowed.includes(match[1]) ? match[1] : fallback;
  return selected.includes(key);
}
function orderedJourney(items, official, prefix) {
  return items.map((item, index) => ({item,index,row:rawJourneyRecord(official, `${prefix}-${item[0]}`)}))
    .filter(entry => entry.row?.enabled !== false)
    .sort((a,b) => {
      const rank = entry => Number.isFinite(Number(entry.row?.sort_order)) && Number(entry.row?.sort_order) > 0 ? Number(entry.row.sort_order) : entry.index + 1;
      return rank(a)-rank(b) || a.index-b.index;
    }).map(entry => entry.item);
}
const imageAllowlist = new Set(['./assets/lifestyle-enjoy.webp','./assets/lifestyle-work.webp','./assets/lifestyle-family.webp','./assets/lifestyle-future.webp']);
export function lifestyleImages(official = {}) { return Object.fromEntries(['enjoy','work','family','future'].map(key => { const candidate = journeyRecord(official, `card-${key}`)?.image_ref; return [key, imageAllowlist.has(candidate) ? candidate : `./assets/lifestyle-${key}.webp`]; })); }
const journeyText = (official, overrides, pageId, id, fallback) => overrides?.cards?.[id]?.headline ?? pageContent(official, pageId).find(row => row.content_id === id)?.headline ?? fallback;

export function getExistingResourceFutureValue(current) {
  const bankValue = normalizeMoneyValue(current?.breakdown?.existingDepositFutureValue);
  if (bankValue != null) return bankValue;
  const values = (current?.details || []).map(item => normalizeMoneyValue(item?.value)).filter(value => value != null);
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
}


export function render(app, state, official, overrides = {}, meta = {}) {
  if (state.summaryPicker) { app.innerHTML = summaryPickerView(state, official); return; }
  if (state.customerView) { app.innerHTML = customerView(state, official, meta, overrides); return; }
  const page = official?.flow?.find(item => item.page_id === state.pageId) || { page_id: state.pageId, title: 'AVA Saving', subtitle: '' };
  const bondOnly = state.pageId === 'S2_MATURITY' && state.session.investmentTools?.includes('bond') && !state.session.investmentTools.includes('fixed_deposit');
  const unifiedDefaults = {LIFESTYLE:{title:'你理想中的未來係邊種？',subtitle:''},GAP:{title:'為咗你理想中的未來，你希望有幾多財富同每月被動收入？',subtitle:'每月收入和未來總金額可以同時設定。'},MINDSET:{title:'這樣的生活，對你有甚麼意義？',subtitle:'從你剛才選擇的生活出發，想像未來可以多一點選擇。'},P1:{title:'而家用緊邊啲方法，去實現你理想中的未來？',subtitle:''},P2:{title:'你認為而家的方法，可以帶你到達理想中的生活嗎？',subtitle:'先看看現在和未來之間的連結。'},CONCERNS:{title:'你有冇諗過以下情況？',subtitle:''},P3:{title:'一齊睇下，你而家嘅安排可以帶你去到理想中的未來嗎？',subtitle:''},P4:{title:'如果新增一種方法，會否更容易達成或接近目標？',subtitle:'保留現有理財工具，探索新增儲蓄的不同安排。'},P7:{title:'了解具體運作',subtitle:''},P6:{title:'你期望要到達的目標',subtitle:''},P5:{title:'持續進行及累積，可帶來預想不到的效果！',subtitle:''},P11:{title:'睇完呢個 Saving Plan 複息戶口，你覺得邊一點最有助你接近理想生活？',subtitle:''},P12:{title:'喺呢個安排下，我哋一齊睇下同你理想未來嘅距離。',subtitle:''}};
  // Only trust unified Sheet titles when the corresponding canonical choice rows
  // exist; older Official caches still contain the pre-unified P1–P4 copy.
  const officialUnified = official?.page_content?.some(item => item.content_id === 'unified-p1-cash' && item.enabled !== false);
  const fallbackHeading = unifiedDefaults[state.pageId] || null;
  const stagedId = { LIFESTYLE: 'LIFESTYLE', GAP: 'GAP', MINDSET: 'MINDSET', P2: 'V113_PURPOSE', CONCERNS: 'CONCERNS' }[state.pageId];
  const staged = official?.stagedFlow?.find(row => row.page_id === stagedId);
  let heading = scenarioHeading(state);
  if (state.session.scenario === 'unified') {
    heading = ['MINDSET','LIFESTYLE','P2','CONCERNS','GAP','P3','P4','P5','P6','P7','P11','P12'].includes(state.pageId) ? fallbackHeading : (staged || fallbackHeading);
    if (!stagedId && officialUnified && fallbackHeading && !['P1','P2','P3','P4','P5','P6','P7','P11','P12'].includes(state.pageId)) heading = page;
  }
  const journeyHeading = state.session.scenario === 'unified' && (official?.journey || []).find(row => /^page\d+$/.test(row.record_id) && row.page_id === state.pageId && row.enabled !== false);
  const configuredHeading = state.session.scenario === 'unified' && pageContent(official, state.pageId).find(row => row.content_id === `v150-title-${state.pageId}`);
  if (configuredHeading) heading = { title: configuredHeading.headline, subtitle: configuredHeading.subtext };
  const revisedJourney = (official?.journey || []).some(row => row.record_id === 'page12' && row.page_id === 'P12');
  const revisedPage = ['P7','P6','P11','P5','P12'].includes(state.pageId);
  if (journeyHeading && (!revisedPage || revisedJourney)) heading = { title: journeyHeading.subject, subtitle: journeyHeading.content };
  const localPage = overrides.pages?.[state.pageId] || {};
  if (state.session.scenario === 'unified' && ['GAP','P3'].includes(state.pageId)) heading=unifiedDefaults[state.pageId];
  if (state.pageId === 'CLOSING') heading={title:journeyRecord(official,'page13')?.subject || '配合 Saving Plan，讓理想更容易實現',subtitle:''};
  const title = Object.prototype.hasOwnProperty.call(localPage, 'title') ? localPage.title : bondOnly ? '如果債券有到期日，下一步會點？' : heading?.title || page.title;
  const subtitle = Object.prototype.hasOwnProperty.call(localPage, 'subtitle') ? localPage.subtitle : heading?.subtitle ?? page.subtitle;
  const synthetic = scenarioPage(state.pageId);
  const body = page.page_id.startsWith('LOCAL_') ? customPage(page) : (synthetic?.body(state, official) || ({ LIFESTYLE:lifestylePage, GAP:gapPage, MINDSET:mindsetPage, P1:p1, P2:p2, CONCERNS:concernsPage, P3:p3, P4:p4, P5:p5, P6:p6, P7:p7, P11:appreciationPage, P12:unifiedComparison, CLOSING:closingPage }[state.pageId]?.(state, official, overrides) || unavailable('未有這一頁的官方內容。')));
  const step = ['LIFESTYLE', 'MINDSET', 'P1', 'P2', 'GAP', 'CONCERNS', 'P3', 'P4', 'P7', 'P6', 'P11', 'P5', 'P12', 'CLOSING'].indexOf(state.pageId);
  const displayId = state.session.scenario === 'unified' && step >= 0 ? `P${step + 1}` : page.page_id;
  app.innerHTML = `<div class="front-wrap" data-ava-mode="${state.mode}" data-journey-step="${state.session.scenario === 'unified' && step >= 0 ? step + 1 : ''}">
    <section class="ava-concept ava-main-card" aria-labelledby="page-title">
      <div class="flow-context">
        <div class="eyebrow">${esc(displayId)} · ${state.mode === 'edit' ? '編輯模式' : '對話進行中'}</div>
        <div class="flow-title-row"><h1 class="ava-page-title" id="page-title">${esc(title)}</h1>${state.session.scenario === 'unified' && ['P6','P12'].includes(state.pageId) ? comparisonModeControl(state, official) : ''}</div>
        <p class="ava-support">${esc(subtitle)}</p>
      </div>
      <div class="flow-body">${state.history.length && body.lastIndexOf('<div class="actions">') >= 0
        ? body.slice(0, body.lastIndexOf('<div class="actions">')) + body.slice(body.lastIndexOf('<div class="actions">')).replace('<div class="actions">','<div class="actions journey-actions"><button class="ava-button ava-button--secondary back-link" data-action="back" type="button" aria-label="返回上一頁">← 返回</button>')
        : body + (state.history.length ? '<div class="actions journey-actions"><button class="ava-button ava-button--secondary back-link" data-action="back" type="button" aria-label="返回上一頁">← 返回</button></div>' : '')}</div>

    </section>
  </div>`;
  if (state.mode === 'edit') renderEditPanel(app, state, page, title, subtitle, official);
  if (state.mode === 'preview') renderPreviewPanel(app);
}

function scenarioHeading(state) {
  if (state.session.scenario !== 'scenario2' && state.session.scenario !== 'scenario3') return null;
  return ({
    P2: { title: '你希望呢筆錢將來用喺邊？', subtitle: '先了解想為未來準備的方向。' },
    P3: { title: '如果另外建立一筆複利儲蓄安排？', subtitle: '先輸入每年安排金額，之後再睇官方已知數字。' },
    P4: { title: '另一筆複利儲蓄安排，時間行落去會點？', subtitle: '呢度只展示複利儲蓄安排的官方已知價值。' }
  })[state.pageId] || null;
}

const SCENARIO_PAGES = {
  START: start,
  S2_TOOLS: scenario2Tools,
  S2_MARKET: state => scenario2Market(state),
  S2_MATURITY: scenario2Maturity,
  S2_MIXED: scenario2Mixed,
  S3_GOALS: scenario3Goals,
  S3_TRADEOFF: scenario3Tradeoff
};

function scenarioPage(pageId) { const body = SCENARIO_PAGES[pageId]; return body ? { body } : null; }

function start(state, official) {
  const entries = pageContent(official, 'START');
  return `<div class="scenario-grid" aria-label="選擇對話方向">${['scenario1', 'scenario2', 'scenario3'].map((key, index) => {
    const card = entries.find(item => item.action_key === key);
    return `<button class="ava-card ava-card--interactive scenario-card" data-action="select-scenario" data-value="${key}" data-card-id="${esc(card?.content_id || key)}" type="button"><span class="scenario-icon" aria-hidden="true">${['○','＋','△'][index]}</span><span><strong>${esc(card?.headline || '')}</strong><small>${esc(card?.subtext || '')}</small></span></button>`;
  }).join('')}</div><p class="quiet-note">你可以先講，我哋只係用呢個選擇幫手接住之後嘅畫面。</p>`;
}

const LIFESTYLES = [
  ['enjoy','享受生活'], ['work','被動收入'], ['family','實現夢想'], ['future','提升生活質素']
];
export function lifestyleLabels(official = {}, overrides = {}) { return Object.fromEntries(LIFESTYLES.map(([key, fallback]) => { const custom=overrides?.cards?.[`v142-lifestyle-${key}`]?.headline; const label=journeyRecord(official, `card-${key}`)?.subject ?? journeyText(official, overrides, 'LIFESTYLE', `v142-lifestyle-${key}`, fallback); return [key, custom ?? (key==='work' && ['自由自主','自由自在'].includes(label) ? '被動收入' : label)]; })); }
function lifestylePage(state, official, overrides) {
  const selected = state.session.lifestyles || []; const labels = lifestyleLabels(official, overrides), images = lifestyleImages(official);
  const cards = orderedJourney(LIFESTYLES, official, 'card').map(([key, label]) => {
    const id = `v142-lifestyle-${key}`;
    const row = pageContent(official, 'LIFESTYLE').find(item => item.content_id === id);
    const title = labels[key];
    const checked = selected.includes(key);
    return `<button class="lifestyle-card ${checked ? 'is-selected' : ''}" data-action="toggle-lifestyle" data-value="${key}" data-card-id="${id}" aria-pressed="${checked}" type="button"><img src="${esc(images[key])}" alt="" loading="eager"><span><strong>${esc(title)}</strong><i aria-hidden="true">${checked ? '✓' : '○'}</i></span></button>`;
  }).join('');
  return `<div class="lifestyle-grid">${cards}</div><div class="actions"><button class="ava-button ava-button--primary" data-action="continue-lifestyle" type="button">繼續下一步 →</button></div>`;
}
function gapText(official, overrides, id, fallback) {
  return overrides?.cards?.[id]?.headline ?? pageContent(official, 'GAP').find(item => item.content_id === id)?.headline ?? fallback;
}
export function gapResult(session, official = {}, overrides = {}) {
  const target = normalizeMoneyValue(session.targetMonthly), existing = normalizeMoneyValue(session.existingMonthly);
  const max = Math.max(target ?? 0, existing ?? 0, 1);
  const line = (label, amount, cls) => `<div class="gap-label"><span>${label}</span><strong>${amount == null ? (cls === 'gap-target' ? '未有預算' : '未知道') : money(amount)}</strong></div><div class="gap-track"><span class="gap-fill ${cls}" style="width:${amount == null ? 0 : Math.min(100, amount / max * 100)}%"></span></div>`;
  let result = '輸入期望收入及現有安排預計收入，了解兩者差額。';
  if (target != null && existing == null) result = '現有安排收入未知道，暫時未能計算差額。';
  if (target != null && existing != null) { const d = target - existing; result = d > 0 ? `每月相差 ${money(d)} · 每年相差 ${money(d * 12)}` : `現有安排已達到期望${d < 0 ? `，每月多 ${money(-d)} · 每年多 ${money(-d * 12)}` : ''}。`; }
  const capitalTarget = normalizeMoneyValue(session.targetCapital), capitalExisting = normalizeMoneyValue(session.existingCapital);
  const capitalResult = capitalTarget == null ? '輸入期望總金額及現有安排預計總金額，了解兩者差額。' : capitalExisting == null ? '現有安排預計總金額未知道，暫時未能計算差額。' : capitalTarget > capitalExisting ? `總金額相差 ${money(capitalTarget - capitalExisting)}` : `現有安排已達到期望總金額${capitalExisting > capitalTarget ? `，多 ${money(capitalExisting - capitalTarget)}` : ''}。`;
  return `${line('期望每月收入',target,'gap-target')}${line('現有安排預計每月收入',existing,'gap-existing')}<p class="gap-result" aria-live="polite">${result}</p><div class="gap-capital"><h3>未來總金額</h3><p>期望 ${capitalTarget == null ? '未有預算' : money(capitalTarget)} · 現有安排預計 ${capitalExisting == null ? '未知道' : money(capitalExisting)}</p><p aria-live="polite">${capitalResult}</p></div><p class="calculation-note" data-gap-content="gap-disclosure">${esc(gapText(official, overrides, 'gap-disclosure', '以上是你輸入的期望和估計，並非產品保證或預測收益。'))}</p>`;
}
function guideText(official, id, fallback, overrides = {}) {
  return overrides.cards?.[id]?.headline ?? (journeyRecord(official, id)?.content || fallback);
}
function gapPage(state, official, overrides) {
  const label = (id, fallback) => esc(gapText(official, overrides, id, fallback));
  const guide = guideText(official, 'goal-guide', '你認為理想財富需要靠時間慢慢累積，還是希望一夜之間達成或接近目標？', overrides);
  return `<div class="future-fields"><label class="ava-label"><span data-gap-content="v142-p06-age">${label('v142-p06-age','目前年齡')}</span><input class="ava-input" id="customer-age" type="number" min="0" max="120" step="1" data-field="currentAge" value="${esc(state.session.currentAge ?? '')}" placeholder="例如 40"></label><label class="ava-label"><span data-gap-content="v142-goal-age">${label('v142-goal-age','希望實現嘅年齡')}</span><input class="ava-input" id="target-age" type="number" min="0" max="120" step="1" data-field="targetAge" value="${esc(state.session.targetAge ?? '')}"></label></div>${state.session.ageError ? '<p role="alert">請先輸入有效的目前年齡。</p>' : ''}${state.session.targetAgeError ? '<p role="alert">目標年齡須為 0 至 120 歲，並不可早於目前年齡。</p>' : ''}<div class="gap-inputs"><label class="ava-label"><span data-gap-content="gap-target">${label('gap-target','期望每月被動收入')}</span><div class="money-input"><span>HK$</span><input data-field="targetMonthly" data-money-input inputmode="numeric" value="${inputMoney(state.session.targetMonthly)}"></div></label><label class="ava-label"><span data-gap-content="v142-goal-capital">${label('v142-goal-capital','期望未來的財富')}</span><div class="money-input"><span>HK$</span><input data-field="targetCapital" data-money-input inputmode="numeric" value="${inputMoney(state.session.targetCapital)}"></div></label></div><p class="journey-guide" data-journey-content="goal-guide">${esc(guide)}</p><div class="actions"><button class="ava-button ava-button--primary" data-action="continue-gap" type="button">繼續下一步 →</button></div>`;
}

const LIFESTYLE_PROMPTS = {enjoy:'如果生活可以留更多時間畀自己，你最想怎樣享受每一天？',work:'如果每月多一份被動收入，你最想用呢筆收入安排啲咩？',family:'如果有資源實現一直想做的事，你最想先完成哪個夢想？',future:'未來想維持怎樣的生活質素，才令你覺得安心？'};
function lifestylePrompt(official, overrides, key) {
  const prompt=journeyRecord(official, `prompt-${key}`)?.content ?? journeyText(official, overrides, 'MINDSET', `v142-p02-${key}`, LIFESTYLE_PROMPTS[key]);
  return key==='work' && prompt.includes('工作變成選擇而非必須') ? LIFESTYLE_PROMPTS.work : prompt;
}
function mindsetPage(state, official, overrides) {
  const labels = lifestyleLabels(official, overrides), images = lifestyleImages(official);
  const allowed = LIFESTYLES.map(([key]) => key);
  const selected = orderedJourney(LIFESTYLES, official, 'prompt').filter(([key]) => journeyVisible(official, `card-${key}`) && journeyCondition(rawJourneyRecord(official, `prompt-${key}`), state.session.lifestyles || [], allowed, key));
  const content = selected.length ? selected.map(([key]) => `<article class="context-card"><img src="${esc(images[key])}" alt=""><div><strong>${esc(labels[key])}</strong><p data-journey-content="v142-p02-${key}">${esc((overrides?.cards?.[`v142-p02-${key}`]?.headline ?? lifestylePrompt(official, overrides, key)))}</p></div></article>`).join('') : '<p>你想像中的未來生活，最希望有哪些選擇？</p>';
  return `<div class="context-grid">${content}</div><div class="actions"><button type="button" class="ava-button ava-button--primary" data-action="continue-mindset">繼續 →</button></div>`;
}

const UNIFIED_CHOICES = {
  P1: [['cash','銀行存款'], ['fixed_deposit','定期存款'], ['market','股票／ETF'], ['saving_plan','儲蓄計劃']],
  P2: [['flexibility','靈活性'], ['growth_income','財富增長／收息'], ['future','為未來預備'], ['stability','穩定']]
};
function unifiedChoices(state, official, overrides, pageId) {
  const selected = pageId === 'P1' ? (state.session.selectedTools || []) : selectedPurposes(state.session);
  const options = UNIFIED_CHOICES[pageId].map(([key, label]) => {
    const id = `unified-${pageId.toLowerCase()}-${key}`;
    const local = overrides?.cards?.[id];
    const officialCard = pageContent(official, pageId).find(card => card.content_id === id && card.enabled !== false);
    const legacy = pageContent(official, pageId).find(card => card.action_key === key && overrides?.cards?.[card.content_id]);
    const title = local?.headline ?? officialCard?.headline ?? legacy?.headline ?? label;
    const checked = selected.includes(key);
    return `<button class="ava-card ava-card--interactive ${checked ? 'is-selected' : ''}" data-action="${pageId === 'P1' ? 'toggle-unified-tool' : 'select-unified-purpose'}" data-value="${key}" data-card-id="${id}" aria-pressed="${checked}" type="button"><span class="card-icon" aria-hidden="true">${checked ? '✓' : ({cash:'🏦',fixed_deposit:'⏳',market:'📈',saving_plan:'🌱'})[key] || '○'}</span><span><strong>${esc(title)}</strong></span></button>`;
  }).join('');
  const life = LIFESTYLES.filter(([key]) => (state.session.lifestyles || []).includes(key)).map(([,label]) => label).join('、');
  const emotional = pageId === 'P2' ? `<p class="guided-prompt">${life ? `你剛才提到「${esc(life)}」。` : '想一想未來的生活。'} 如果你的安排可以支持這些選擇，對你和重要的人有甚麼意義？</p>` : '';
  return `${emotional}<div class="conversation-grid">${options}</div><div class="actions"><button class="ava-button ava-button--primary" data-action="${pageId === 'P1' ? 'continue-unified-tools' : 'continue-unified-purpose'}" type="button" ${selected.length ? '' : 'disabled'}>${pageId === 'P1' ? '繼續 →' : '繼續下一步 →'}</button></div>`;
}
const CONCERNS = [
  ['market','市場波動','當你需要用錢嘅時候，如果市場剛好下跌，你會點樣安排？'],
  ['deposit','息口變化','如果將來定期息口下降，你預期嘅利息收入又會有咩改變？'],
  ['income','未來收入','如果有一日唔再依賴工作，你現有嘅資產可以每月為你帶來幾多收入？']
];
function concernsPage(state, official, overrides = {}) {
  const selected = state.session.selectedTools || [];
  const concerns = {cash:['銀行存款','銀行存款年息可能隨市場息口改變。'],fixed_deposit:['定期存款','定期到期後，續期息率、年期及不同銀行的條件都可能改變。會否繼續存放，亦要視乎當時情況。'],market:['股票／ETF','市場走勢難以預計，因此未來需要用錢時，資產價值亦無法預先確定。'],saving_plan:['儲蓄計劃','可按保單條款了解保證及非保證利益。']};
  const allowed = Object.keys(concerns);
  const cards = orderedJourney(Object.entries(concerns), official, 'concern').filter(([key]) => selected.includes(key) && journeyCondition(rawJourneyRecord(official, `concern-${key}`), selected, allowed, key)).map(([key,entry]) => `<article class="ava-card guided-card"><strong>${esc(journeyRecord(official, `concern-${key}`)?.subject ?? entry[0])}</strong><p>${esc(journeyRecord(official, `concern-${key}`)?.content || entry[1])}</p></article>`).join('');
  const guide = guideText(official, 'concern-guide', '如果有一種安排，可以配合你現有嘅理財工具，幫你平衡穩定性、增長潛力同靈活性，你會點睇？', overrides);
  return `${cards ? `<div class="conversation-grid concern-grid">${cards}</div>` : ''}<p class="journey-guide" data-journey-content="concern-guide">${esc(guide)}</p><div class="actions"><button type="button" class="ava-button ava-button--primary" data-action="continue-concerns">繼續下一步 →</button></div>`;
}

function unifiedP3(state, official, overrides) {
  const s=state.session, tools=s.selectedTools || [];
  const labels=tools.map(toolLabel).join(' ＋ ');
  const fixed=currentInstrumentSummary({method:'fixed_deposit',assumptions:s.assumptions});
  const market=tools.includes('market') ? `<article class="resource-card"><h3>股票／ETF · 價值會波動</h3><div class="risk-wave" aria-hidden="true">↗ ↘ ↗</div><p>需要用錢時，市場可能下跌，當時價值未能預先確定。</p></article>` : '';
  const deposit=tools.includes('fixed_deposit') ? `<article class="resource-card"><h3>定期存款 · 到期後再決定</h3><div class="maturity-line">存入 ━━━━ ● 到期</div><p>今期到期金額可按條款計算，續期息率及年期要到時再確認。</p>${holdingEditor('fixedDeposits','定期存款','年期',s.assumptions?.fixedDeposits)}<p data-fixed-total>${fixed.available ? `今期到期合計 ${money(fixed.value)}` : ''}</p></article>` : '';
  return `<p class="current-tools-line">你用緊嘅方法 · <strong>${esc(labels || '未選擇')}</strong></p><div class="ava-card input-card"><div class="input-section"><h3>每年儲蓄</h3><div class="money-input"><span>HK$</span><input id="annual-contribution" data-field="annualContribution" data-money-input inputmode="numeric" value="${inputMoney(s.annualContribution)}"></div></div><div class="input-section"><h3>目前銀行存款</h3><div class="money-input"><span>HK$</span><input id="existing-deposit" data-assumption="existing-deposit" data-money-input inputmode="numeric" value="${inputMoney(s.assumptions?.existingDeposit)}"></div><label class="ava-label">銀行年息 <input id="cash-rate" data-assumption="cash-rate" type="number" min="0" step="0.1" value="${esc(s.assumptions?.cashRate ?? '')}"> %</label></div></div><section class="gap-comparison" data-target-age-outcome>${targetAgeOutcome(s,official,overrides,{compact:true})}</section><div class="concern-grid">${market}${deposit}</div><p class="journey-guide">如果有一種安排，可以配合你現有嘅理財工具，幫你平衡穩定性、增長潛力同靈活性，你會點睇？</p><div class="actions"><button class="ava-button ava-button--primary" data-action="next" type="button">繼續 →</button></div>`;
}

export function v150BankOutcome(session) {
  const current = Number(session.currentAge), target = Number(session.targetAge);
  const annual = normalizeMoneyValue(session.annualContribution), deposit = normalizeMoneyValue(session.assumptions?.existingDeposit);
  if (session.targetAge == null || session.targetAge === '' || !Number.isInteger(target) || !Number.isInteger(current) || target <= current || annual == null || deposit == null) return '<p>輸入目前及目標年齡、銀行存款和每年儲蓄後，才可計算銀行累積效果。</p>';
  const year=target-current; const result=calculateBankProjection({existingDeposit:deposit,cashRate:session.assumptions?.cashRate,annualContribution:annual,projectionYears:year});
  return `<h2>${esc(target)} 歲時的銀行累積效果</h2><strong>${money(result.value)}</strong><p class="calculation-note">每年儲蓄按年末存入；${result.rateKnown ? '按輸入的銀行年息假設，未來息率可能改變。' : '未輸入年息，展示不計利息的本金累積。'}</p>`;
}

function unifiedBankDeposit(session) {
  return session.assumptions?.existingDeposit;
}
function unifiedCashRate(session) {
  return session.assumptions?.cashRate;
}
export function targetAgeOutcome(session, official = {}, overrides = {}, {showAll = false, compact = false} = {}) {
  const label = (id, fallback) => esc(overrides.cards?.[id]?.headline ?? pageContent(official, 'P3').find(row => row.content_id === id)?.headline ?? fallback);
  const age = Number(session.currentAge), targetAge = Number(session.targetAge);
  const validAge = session.currentAge != null && session.currentAge !== '' && session.targetAge != null && session.targetAge !== '' && Number.isInteger(age) && Number.isInteger(targetAge) && targetAge > age;
  const year = validAge ? targetAge - age : null;
  const outcome = validAge ? calculateFairPrincipalComparison({ existingDeposit: unifiedBankDeposit(session), cashRate: unifiedCashRate(session), annualContribution: session.annualContribution, projectionYears: year, official }) : {};
  const capital = normalizeMoneyValue(session.targetCapital);
  const compare = value => capital == null || value == null ? '' : value < capital ? `<p>距離期望總金額仍差 ${money(capital - value)}。</p>` : `<p>已達期望總金額，多出 ${money(value - capital)}。</p>`;
  const bank = outcome.bankTotal == null ? '輸入目前年齡、較後的目標年齡及每年儲蓄金額後顯示。' : `${money(outcome.bankTotal)}（按輸入的銀行年息假設，未輸入按 0% 計；每年儲蓄於年末存入）。`;
  const saving = outcome.available ? `儲蓄計劃官方總值 ${money(outcome.savingPlanValue)}；連同銀行資金合計 ${money(outcome.savingTotal)}。` : validAge && normalizeMoneyValue(session.annualContribution) > 0 ? '官方表格沒有該目標年齡對應年份的數值，未能顯示結果。' : '輸入資料後，如官方表格提供對應年份，才會顯示結果。';
  const selected = session.selectedTools;
  const showBank = showAll || (Array.isArray(selected) && selected.includes('cash')) || normalizeMoneyValue(session.assumptions?.existingDeposit) != null;
  const showFixed = !compact && (showAll || (Array.isArray(selected) ? selected.includes('fixed_deposit') : (session.assumptions?.fixedDeposits || []).some(x => normalizeMoneyValue(x.principal) != null)));
  const showMarket = !compact && (showAll || (Array.isArray(selected) ? selected.includes('market') : normalizeMoneyValue(session.marketPrincipal) != null));
  const validHoldings = (session.assumptions?.fixedDeposits || []).filter(item => item && item.principal !== '' && item.principal != null && item.termYears !== '' && item.termYears != null && item.annualRate !== '' && item.annualRate != null && Number(item.principal) >= 0 && Number(item.termYears) > 0 && Number(item.annualRate) >= 0);
  const fixed = currentInstrumentSummary({method:'fixed_deposit', assumptions:{fixedDeposits:validHoldings}});
  const fixedText = fixed.available ? fixed.details.map((item,index) => `<p>第 ${index+1} 筆：${esc(item.termYears)} 年後今期到期金額 ${money(item.value)}（本金 ${money(item.principal)}，年息 ${pct(item.annualRate)}）。</p>`).join('') : '<p>輸入本金、年期及年息後，可計算今期到期金額。</p>';
  const strategy = (official?.strategies || []).find(x => x.strategy_code === session.previewStrategyCode && x.strategy_code !== 'none');
  const income = strategy && validAge ? calculateOfficial({annualContribution:session.annualContribution,policyYear:year,strategyCode:strategy.strategy_code,official}) : null;
  const incomeText = !strategy ? '選擇已提供的領取安排後，可查看目標年齡的年領金額及每月等值。' : income?.available ? year < Number(strategy.start_year) ? '目標年齡尚未到所選領取起始年份。' : `按${esc(strategy.display_name || '所選安排')}，目標年齡每年領取 ${money(income.annualUsable)}，每月等值 ${money(income.annualUsable / 12)}；實際領取頻率以產品安排為準。` : '官方資料未有目標年齡對應的領取數值，未能計算。';
  const ageHeading = validAge ? `${esc(targetAge)} 歲時的效果` : '目標年齡的效果';
  if (compact) {
    const bankTotal = outcome.bankTotal;
    const heading = overrides?.cards?.['v142-outcome-bank']?.headline ?? pageContent(official, 'P3').find(row => row.content_id === 'v142-outcome-bank')?.headline ?? '銀行存款';
    return `<h2>${validAge ? `${esc(targetAge)} 歲期望效果` : '目標年齡期望效果'}</h2><div class="outcome-grid outcome-grid--bank-only">${comparisonGoalBar({title:heading,value:bankTotal,goal:capital,kind:'bank',official})}</div>`;
  }
  return `<h2>${ageHeading}</h2><div class="outcome-grid">${showBank ? `<article class="outcome-card"><h3 data-journey-content="v142-outcome-bank">${label('v142-outcome-bank','銀行存款')}</h3><p>${bank}</p>${compare(outcome.bankTotal)}</article>` : ''}${showFixed ? `<article class="outcome-card"><h3 data-journey-content="v142-outcome-fixed">${label('v142-outcome-fixed','定期存款')}</h3><p data-journey-content="v142-outcome-fixed-note">${label('v142-outcome-fixed-note','今期條款可作參考；到期後的續期利率和條件尚未確定，能否達成未來目標？')}</p>${fixedText}</article>` : ''}${showMarket ? `<article class="outcome-card"><h3 data-journey-content="v142-outcome-market">${label('v142-outcome-market','股票／ETF')}</h3><p data-journey-content="v142-outcome-market-note">${label('v142-outcome-market-note','價值會受市場波動影響，需要用錢時的價值不能預先確定，能否達成未來目標？')}</p></article>` : ''}<article class="outcome-card outcome-card--saving"><h3 data-journey-content="v142-outcome-saving">${label('v142-outcome-saving','加入儲蓄計劃')}</h3><p>${saving}</p>${compare(outcome.savingTotal)}<p data-monthly-outcome>${incomeText}</p></article></div><p class="calculation-note">以上是模擬及客戶期望；銀行假設並非未來利率保證。儲蓄計劃數值按現有官方資料及每年儲蓄計算，未分開保證及非保證利益，詳情以正式產品文件為準。${normalizeMoneyValue(session.targetMonthly) == null ? '' : `期望每月收入 ${money(session.targetMonthly)}；${income?.available && year >= Number(strategy?.start_year) ? '所示每月數字只是年領金額除以 12，並不代表按月支付或終身持續。上方累積價值與所選領取安排為不同情境，不可直接相加。' : '未有足夠資料計算所選安排的每月等值。'}` }</p>`;
}

function unifiedP4(state, official, overrides = {}) {
  const years = supportedYears(official, 'none');
  const year = years.includes(state.session.policyYear) ? state.session.policyYear : years[0];
  const rail = ageYearRail({id:'comparison-time-rail',items:years.map(year => ({year})),selected:year,state});
  const annual = normalizeMoneyValue(state.session.annualContribution);
  const deposit = normalizeMoneyValue(unifiedBankDeposit(state.session));
  const fair = deposit == null ? {} : calculateFairPrincipalComparison({existingDeposit:deposit,cashRate:unifiedCashRate(state.session),annualContribution:annual,projectionYears:year,official});
  const fallbackNote = state.session.targetYearFallback ? `<p class="calculation-note">${esc(state.session.targetYearFallback)}</p>` : '';
  const total = fair.bankAnnualPrincipal ?? null;
  const first = fair.savingContributionPrincipal ?? null;
  const ratio = total > 0 && first != null ? Math.max(0, Math.min(100, first / total * 100)) : 0;
  const difference = fair.bankTotal != null && fair.savingTotal != null ? fair.savingTotal - fair.bankTotal : null;
  const tools = state.session.selectedTools || [];
  const hasFixed = tools.includes('fixed_deposit');
  const hasMarket = tools.includes('market');
  const fixed = currentInstrumentSummary({method:'fixed_deposit', assumptions:state.session.assumptions});
  const open = state.session.optionalOpen || {};
  const note = (id, fallback) => esc(overrides.cards?.[id]?.headline ?? pageContent(official, 'P3').find(row => row.content_id === id)?.headline ?? fallback);
  const existing = '';
  return `${fallbackNote}<div class="p4-common-principal"><span>目前銀行存款</span><strong>${money(deposit)}</strong><small>每年新增儲蓄 ${money(annual)} · 第${esc(year)}年累積新增儲蓄本金 ${money(total)}</small></div><div class="time-bar-card timeline-rail-card"><div class="time-bar-heading"><span>向左右探索時間</span><span>左右滑動查看更多</span></div>${rail}</div><section class="p4-visual-story" data-p4-design="unified"><h2>加入複利戶口</h2><div class="p4-split-bars"><div class="p4-bar-title"><strong>全部放銀行</strong><strong>${money(total)}</strong></div><div class="p4-colored-bar"><span class="p4-color-bank" style="width:100%"></span></div><div class="p4-bar-title"><strong>銀行＋複利戶口</strong><strong>${money(total)}</strong></div><div class="p4-colored-bar"><span class="p4-color-saving" style="width:${ratio}%"></span><span class="p4-color-bank" style="width:${100-ratio}%"></span></div><p class="p4-bar-key"><span><i class="p4-key-saving"></i>首5年複利戶口</span><span><i class="p4-key-bank"></i>其後銀行儲蓄</span></p></div><div class="p4-simple-outcomes"><div class="p4-simple-outcome"><span>全部銀行</span><strong>${money(fair.bankTotal)}</strong></div><div class="p4-simple-outcome p4-simple-outcome--saving"><span>加入複利戶口</span><strong>${money(fair.savingTotal)}</strong></div></div>${difference == null ? '<p class="p4-small-caveat">官方價值暫不可用，未能計算模擬差額。</p>' : `<div class="p4-total-difference"><span>加入複利戶口後，${difference === 0 ? '與只放銀行相同' : '較只放銀行' + (difference < 0 ? '少' : '多')}</span><strong${difference > 0 ? ' class="p4-difference-positive"' : ''}>${difference > 0 ? '+' : difference < 0 ? '−' : ''}${money(Math.abs(difference))}</strong></div>`}${existing}</section><div class="actions"><button class="ava-button ava-button--primary" data-action="next" type="button">了解點樣運作 →</button></div>`;
}
function p1(state, official, overrides) { if (state.session.scenario === 'unified') return unifiedChoices(state, official, overrides, 'P1'); return `<div class="conversation-grid">${pageContent(official, 'P1').map(card => choice(card, 'method')).join('')}</div><p class="quiet-note">你可以先講，我哋只係用呢個選擇幫手接住之後嘅畫面。</p>`; }
function p2(state, official, overrides) {
  if (state.session.scenario !== 'unified') return `<div class="conversation-grid">${pageContent(official, 'P2').map(card => choice(card, 'purpose')).join('')}</div>`;
  const life = orderedJourney(LIFESTYLES, official, 'card').filter(([key]) => (state.session.lifestyles || []).includes(key));
  const labels = lifestyleLabels(official, overrides), images = lifestyleImages(official);
  const tools = (state.session.selectedTools || []).map(toolLabel);
  const txt = (id, fallback) => esc(journeyText(official, overrides, 'P2', id, fallback));
  const choices = orderedJourney([['confident','有信心可以達到'],['partial','應該可以，但未必完全達到'],['uncertain','暫時未有把握'],['uncalculated','未有認真計算過']], official, 'confidence');
  return `<section class="bridge-summary"><div><span>${txt('v142-p04-current','你現有的安排')}</span><strong>${esc(tools.join(' · ') || '尚未選擇')}</strong></div><div><span>${txt('v142-p04-future','你想要的未來')}</span><div class="bridge-images">${life.length ? life.map(([key]) => `<figure><img src="${esc(images[key])}" alt=""><figcaption>${esc(labels[key])}</figcaption></figure>`).join('') : '<p>你心目中的生活</p>'}</div></div></section>
  <p class="bridge-question" data-journey-content="v142-p04-question">${txt('v142-p04-question','你現有的安排，可以帶你去到想要的未來嗎？')}</p>
  <div class="conversation-grid">${choices.map(([value,label]) => `<button type="button" class="ava-card ava-card--interactive ${state.session.confidence === value ? 'is-selected' : ''}" data-action="select-confidence" data-value="${value}" aria-pressed="${state.session.confidence === value}">${esc(journeyRecord(official, `confidence-${value}`)?.subject ?? label)}</button>`).join('')}</div>
  <div class="actions"><button type="button" class="ava-button ava-button--primary" data-action="continue-unified-purpose">繼續下一步 →</button></div>`;
}
function choice(card, kind) { return `<button class="ava-card ava-card--interactive" data-action="select-${kind}" data-value="${esc(card.action_key)}" data-card-id="${esc(card.content_id || card.action_key)}" type="button"><span class="card-icon" aria-hidden="true">${kind === 'method' ? '○' : '✦'}</span><span><strong>${esc(card.headline)}</strong><small>${esc(card.subtext)}</small></span></button>`; }

function scenario2Tools(state, official) {
  const selected = state.session.investmentTools || [];
  const cards = pageContent(official, 'S2_TOOLS');
  return `<div class="tool-grid">${INVESTMENT_TOOLS.map(([key, label, note]) => { const card = cards.find(item => item.action_key === key); return `<button class="tool-card ${selected.includes(key) ? 'is-selected' : ''}" data-action="toggle-investment-tool" data-value="${key}" data-card-id="${esc(card?.content_id || key)}" type="button" aria-pressed="${selected.includes(key)}"><span class="tool-symbol" aria-hidden="true">${selected.includes(key) ? '✓' : '○'}</span><strong>${esc(card?.headline || label)}</strong><small>${esc(card?.subtext || note)}</small></button>`; }).join('')}</div><p class="selection-count">${selected.length ? `已選 ${selected.length} 項` : '可以揀多過一項'}</p><div class="actions"><button class="ava-button ava-button--primary" data-action="continue-investment-tools" type="button" ${selected.length ? '' : 'disabled'}>睇下時間同市場會帶來咩考慮 →</button></div>`;
}

function marketSelection(state) {
  const tools = state.session.investmentTools || [];
  const keys = marketHistoryKeys({ stocks: state.session.scenario === 'unified' || tools.includes('stock'), etfs: state.session.scenario === 'unified' || tools.includes('etf') });
  const activeKey = keys.includes(state.session.marketHistorySeries) ? state.session.marketHistorySeries : keys[0];
  const series = normalizedMarketSeries(activeKey);
  const years = series?.observations.map(item => item.year) || [];
  const startYear = years.includes(String(state.session.marketStartYear)) ? String(state.session.marketStartYear) : years[0];
  const endYear = years.includes(String(state.session.marketEndYear)) ? String(state.session.marketEndYear) : years[years.length - 1];
  return { tools, keys, activeKey, series, years, startYear, endYear };
}

const marketDateLabel = (value, series) => series?.frequency === 'monthly' && String(value).endsWith('-01') && value !== series.dataThroughDate ? String(value).slice(0, 7) : value;

const signedMoney = value => {
  const parsed = normalizeMoneyValue(Math.abs(Number(value)));
  return parsed == null ? '—' : `${Number(value) >= 0 ? '+' : '-'}HK$ ${Math.round(parsed).toLocaleString('en-US')}`;
};

const signedPercent = value => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? `${parsed >= 0 ? '+' : ''}${parsed.toFixed(1)}%` : '—';
};

export function marketSimulatorResult(state) {
  const { activeKey, series, startYear, endYear } = marketSelection(state);
  const result = simulateMarketHistory({
    seriesKey: activeKey,
    principal: state.session.marketPrincipal,
    startYear,
    endYear
  });
  if (!result.available) {
    return `<div class="market-simulator-result__empty" role="status">請輸入本金，並選擇較後的需要使用年份，先睇歷史模擬結果。</div>`;
  }
  const basis = series?.kind === 'index'
    ? '按指數價格變化模擬，不包括股息。'
    : '按歷史價格變化模擬，不包括派息。';
  return `<div class="market-simulator-result__main"><span>歷史模擬結果</span><strong>${money(result.simulatedValue)}</strong></div>
    <dl class="market-result-list">
      <div><dt>投入本金</dt><dd>${money(result.principal)}</dd></div>
      <div><dt>由</dt><dd>${esc(marketDateLabel(result.startYear, series))} → ${esc(marketDateLabel(result.endYear, series))}</dd></div>
      <div><dt>盈利／虧損</dt><dd>${signedMoney(result.profitLoss)}</dd></div>
      <div><dt>歷史變化</dt><dd>${signedPercent(result.returnPercent)}</dd></div>
    </dl>
    <p class="market-result-basis">${esc(basis)}</p>${expandableBreakdown('market', `<p>${esc(series?.label)} · 資料來源：${esc(series?.sourceName)}</p><p>${esc(marketDateLabel(result.startYear, series))} 觀察值：${esc(result.startValue)}；${esc(marketDateLabel(result.endYear, series))} 觀察值：${esc(result.endValue)}（${esc(series?.rawDataType)}）</p>${detailRow('起始金額', result.principal)}<p>歷史變化：${signedPercent(result.returnPercent)}</p>${detailRow('盈利／虧損', result.profitLoss)}${detailRow('期末價值', result.simulatedValue)}<p>歷史表現不保證未來回報。</p>`)}`;
}

function scenario2Market(state, embedded = false) {
  const { tools, keys, activeKey, series, years, startYear, endYear } = marketSelection(state);
  const mixed = tools.some(key => key === 'stock' || key === 'etf') && tools.some(key => key === 'fixed_deposit' || key === 'bond');
  if (!series) {
    return `<div class="visual-stage" data-market-simulator><div class="history-series-tabs market-selector" role="tablist" aria-label="市場指數／ETF例子">${keys.map(key => `<button class="year-chip ${key === activeKey ? 'is-selected' : ''}" data-action="select-market-history-series" data-value="${key}" type="button" role="tab" aria-selected="${key === activeKey}">${esc(SCENARIO2_MARKET_HISTORY[key]?.shortLabel || key)}</button>`).join('')}</div><p role="status">${esc(SCENARIO2_MARKET_HISTORY[activeKey]?.shortLabel || '市場')} 歷史資料暫未取得。</p></div>`;
  }
  const allValues = series?.observations || [];
  const period = state.session.marketChartView === 'period' && startYear && endYear && startYear < endYear;
  const filtered = period ? allValues.filter(item => item.year >= startYear && item.year <= endYear) : allValues;
  const values = filtered.length ? filtered : allValues;
  const chartValues = period ? values : marketChartObservations(series);
  const chartDates = new Set(chartValues.map(item => item.year));
  const min = Math.min(...values.map(item => item.normalized));
  const max = Math.max(...values.map(item => item.normalized));
  const points = values.map((item, index) => {
    const fraction = series.frequency === 'monthly'
      ? (Date.parse(item.year) - Date.parse(values[0].year)) / (Date.parse(values.at(-1).year) - Date.parse(values[0].year) || 1)
      : index / Math.max(1, values.length - 1);
    const x = 28 + fraction * 544;
    const y = 106 - ((item.normalized - min) / Math.max(Number.EPSILON, max - min)) * 78;
    return { ...item, x: x.toFixed(1), y: y.toFixed(1) };
  });
  const annualChanges = allValues.slice(1).map((item, i) => item.normalized / allValues[i].normalized - 1).filter(Number.isFinite);
  const averageChange = annualChanges.reduce((sum, value) => sum + value, 0) / (annualChanges.length || 1);
  const volatility = annualChanges.length > 1 ? Math.sqrt(annualChanges.reduce((sum, value) => sum + (value - averageChange) ** 2, 0) / (annualChanges.length - 1)) : null;
  let peak = 0, drawdown = 0;
  for (const item of allValues) { peak = Math.max(peak, item.normalized); if (peak > 0) drawdown = Math.min(drawdown, item.normalized / peak - 1); }
  const startPoint = points.find(item => item.year === startYear) || points[0];
  const endPoint = points.find(item => item.year === endYear) || points[points.length - 1];
  const selectorLabel = tools.includes('stock') && tools.includes('etf') ? '市場指數／ETF例子' : tools.includes('etf') ? 'ETF例子' : '股票市場';
  const disclosure = `${marketDateLabel(years[0], series)}–${marketDateLabel(years.at(-1), series)} · ${years.length} 個${series.frequency === 'monthly' ? '月末' : '年度'}觀察${series.frequency === 'monthly' ? `（圖表：${period ? '參與期間以月度顯示' : '完整走勢以季度及最新月份顯示'}；缺少交易日的觀察只顯示月份）` : ''} · 歷史數據至 ${series.dataThroughDate} · 資料核對日期 ${series?.verifiedAt || '—'} · 歷史表現不代表未來 · 未計匯率影響。 ${series?.displayBasis || ''}`;
  return `<div class="visual-stage visual-stage--market-simulator" data-market-simulator>
    <div class="market-simulator-heading">
      <strong class="visual-kicker">歷史上，市場價值點樣變化？</strong>
      <small>${esc(series?.shortLabel || '市場歷史參考')} · 以起點 = 100 作歷史走勢比較</small>
    </div>
    <div class="history-series-tabs market-selector" role="tablist" aria-label="${esc(selectorLabel)}">
      ${keys.map(key => { const item = normalizedMarketSeries(key); return `<button class="year-chip ${key === activeKey ? 'is-selected' : ''}" data-action="select-market-history-series" data-value="${key}" type="button" role="tab" aria-selected="${key === activeKey}">${esc(item?.shortLabel || SCENARIO2_MARKET_HISTORY[key]?.shortLabel || key)}</button>`; }).join('')}
    </div>
    <div class="market-view-controls"><button type="button" data-action="market-view-full" aria-pressed="${!period}">完整走勢</button><button type="button" data-action="market-view-period" aria-pressed="${!!period}">參與期間</button></div>
    <div class="market-chart-wrap" data-market-chart data-series="${esc(activeKey)}" data-entry="${esc(startYear)}" data-label="${esc(series.label)}" data-frequency="${esc(series.frequency || 'annual')}" data-value-label="${series.rawDataType?.includes('derived') ? '相對數值' : '收市值'}"><div class="market-tooltip" data-market-tooltip hidden></div><svg class="market-path market-path--compact" viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label="${esc(series?.label || '市場歷史走勢')}：以起點等於100">
      ${startPoint && endPoint ? `<rect class="market-selection" x="${Math.min(Number(startPoint.x),Number(endPoint.x))}" y="10" width="${Math.abs(Number(endPoint.x)-Number(startPoint.x))}" height="100"/>` : ''}
      <polyline class="market-path__line" points="${points.filter(point => chartDates.has(point.year)).map(point => `${point.x},${point.y}`).join(' ')}"/>
      ${points.map(point => `<circle class="market-point" data-market-point-year="${point.year}" data-value="${point.value}" cx="${point.x}" cy="${point.y}" r="${chartDates.has(point.year) ? 3.5 : 0}"/>`).join('')}
      <circle class="market-marker market-marker--start" data-market-marker="start" cx="${startPoint?.x || 28}" cy="${startPoint?.y || 106}" r="6"/>
      <circle class="market-marker market-marker--end" data-market-marker="end" cx="${endPoint?.x || 572}" cy="${endPoint?.y || 106}" r="6"/>
      <line data-crosshair x1="0" x2="0" y1="8" y2="110" hidden/>
    </svg></div>
    ${embedded && series.frequency !== 'monthly' && volatility != null ? `<p class="p4-small-caveat">歷史年變化波幅（標準差）${(volatility * 100).toFixed(1)}%；年末觀察最大跌幅 ${(drawdown * 100).toFixed(1)}%。只按現有年度觀察計算，不包括年內高低位。</p>` : ''}
    ${embedded ? `<details data-optional="market-simulator" ${state.session.optionalOpen?.['market-simulator'] ? 'open' : ''}><summary>歷史模擬</summary>` : ''}<div class="market-simulator-controls">
      <label class="ava-label">本金<div class="money-input"><span>HK$</span><input data-market-principal data-money-input inputmode="numeric" type="text" value="${inputMoney(state.session.marketPrincipal)}" placeholder="100000"></div></label>
      <label class="ava-label">參與日期<select class="ava-input" data-market-start>${years.map(year => `<option value="${year}" ${year === startYear ? 'selected' : ''}>${esc(marketDateLabel(year, series))}</option>`).join('')}</select></label>
      <label class="ava-label">需要使用日期<select class="ava-input" data-market-end>${years.map(year => `<option value="${year}" ${year === endYear ? 'selected' : ''}>${esc(marketDateLabel(year, series))}</option>`).join('')}</select></label>
    </div>
    <div data-market-result>${marketSimulatorResult(state)}</div>
    ${embedded ? '</details>' : ''}${embedded ? '' : `<section class="market-reflection" aria-label="歷史結果反思">
      <strong>歷史行完，我哋可以睇到結果；但如果今日開始，未來需要用錢嗰一年，結果又可唔可以預先知道？</strong>
      <p>歷史數據可以計算過去，但未來市場結果無法預先確定。</p>
    </section>`}
    <details class="market-source"><summary>資料來源 ⓘ</summary><small>${esc(series?.primarySource?.name || '已核對的歷史資料')} · 資料期間 ${marketDateLabel(years[0], series) || '—'}–${marketDateLabel(years[years.length - 1], series) || '—'}</small></details>
    <p class="history-disclosure">${esc(disclosure)}</p>
    ${!embedded && simulateMarketHistory({ seriesKey: activeKey, principal: state.session.marketPrincipal, startYear, endYear }).available ? scenario2ResourceBridge(state, mixed ? 'continue-market-to-maturity' : 'continue-scenario2-to-saving') : ''}
  </div>`;
}
function scenario2Maturity(state) {
  const selected = state.session.maturityResponse;
  const bondOnly = state.session.investmentTools?.includes('bond') && !state.session.investmentTools.includes('fixed_deposit');
  const mixed = state.session.investmentTools?.some(key => key === 'stock' || key === 'etf') && state.session.investmentTools?.some(key => key === 'fixed_deposit' || key === 'bond');
  const maturityLabels = (state.session.investmentTools || []).filter(key => key === 'fixed_deposit' || key === 'bond').map(toolLabel).join(' ＋ ');
  const responses = [['renew', bondOnly ? '查看到期安排' : '續期'],['compare','再比較其他選擇'],['switch','轉另一種工具'],['later','到時先決定']];
  return `<div class="visual-stage"><strong class="visual-kicker">${esc(maturityLabels)} · ${bondOnly ? '如有到期日' : '到期時間線'}</strong><div class="maturity-visual"><div><b>今日</b><span>現有安排</span></div><i aria-hidden="true">→</i><div><b>${bondOnly ? '如有到期日' : '到期'}</b><span>再出現決定點</span></div><i aria-hidden="true">→</i><div><b>下一步？</b><span>按當時情況再選</span></div></div></div><div class="response-grid maturity-choices">${responses.map(([key,label]) => `<button class="response-card ${selected === key ? 'is-selected' : ''}" data-action="select-maturity-response" data-value="${key}" type="button" aria-pressed="${selected === key}"><strong>${label}</strong></button>`).join('')}</div><p class="selection-note" role="status">${selected ? '長期需要可能經過多次到期與再投資決定；實際條件要看當時的利率、產品條款及相關風險。' : '揀一個你會考慮的下一步，睇下時間線點樣延伸。'}</p>${selected ? `<div class="horizon-line" aria-label="長期時間線">${[1, 2, 5, 10, 15].map(year => `<button class="year-chip ${Number(state.session.maturityHorizon) === year ? 'is-selected' : ''}" data-action="select-maturity-horizon" data-value="${year}" type="button" aria-pressed="${Number(state.session.maturityHorizon) === year}">第${year}年</button>`).join('')}</div>${scenario2ResourceBridge(state, mixed ? 'continue-maturity-to-mixed' : 'continue-scenario2-to-saving')}` : ''}`;
}

function scenario2Mixed(state) { const selected = state.session.investmentTools || []; const market = selected.filter(key => key === 'stock' || key === 'etf').map(toolLabel).join(' ＋ '); const maturity = selected.filter(key => key === 'fixed_deposit' || key === 'bond').map(toolLabel).join(' ＋ '); const focus = state.session.mixedFocus; return `<div class="mixed-visual"><button class="mixed-lane ${focus === 'market' ? 'is-selected' : ''}" data-action="select-mixed-focus" data-value="market" type="button" aria-pressed="${focus === 'market'}"><strong>市場一邊 · ${esc(market)}</strong><span>價值波動，留意需要用錢的時間</span></button><button class="mixed-lane ${focus === 'maturity' ? 'is-selected' : ''}" data-action="select-mixed-focus" data-value="maturity" type="button" aria-pressed="${focus === 'maturity'}"><strong>到期一邊 · ${esc(maturity)}</strong><span>到期時，或要再作投資／儲蓄決定</span></button></div><p class="selection-note" role="status">${focus === 'market' ? '市場參與可以保留，但價值未必在需要使用時剛好有利。' : focus === 'maturity' ? '到期安排可以保留，但日後條款和再投資決定仍要重新看。' : '點選任何一邊，看看不同的時間考慮。'}</p><p class="visual-caption">債券仍有發行方及市場風險，定期條款亦要按實際產品看。</p>${scenario2ResourceBridge(state)}`; }
function scenario2ResourceBridge(state, action = 'continue-scenario2-to-saving') { const selected = state.session.investmentTools || []; const market = selected.some(key => key === 'stock' || key === 'etf'); const maturity = selected.some(key => key === 'fixed_deposit' || key === 'bond'); const role = market && maturity ? '保留市場參與及到期型資源，各有不同考慮。' : market ? '繼續參與市場及其增長機會，同時承受波動。' : '保留較可預先了解條款或到期時間的角色，仍須留意相關風險。'; const nextLabel = action === 'continue-market-to-maturity' ? '睇埋到期之後可以點？ →' : action === 'continue-maturity-to-mixed' ? '睇下兩種考慮點樣共存 →' : '如果另外建立一筆複利儲蓄安排，時間行落去會點？ →'; return `<div class="resource-bridge"><div class="resource-card"><span>現有安排</span><strong>${selected.map(toolLabel).map(esc).join(' ＋ ')}</strong><small>${role}</small></div><div class="bridge-plus" aria-hidden="true">＋</div><div class="resource-card resource-card--new"><span>另一筆預先規劃</span><strong>複利儲蓄安排</strong><small>${action === 'continue-scenario2-to-saving' ? '建立另一條長期資源線；實際價值稍後按官方數據睇。' : '稍後再將兩種時間考慮放埋一齊睇。'}</small></div></div><p class="transition-note">投資／現有安排可以繼續；另一筆未來資源未必要同一時間受市場升跌或到期時點影響。</p><div class="actions"><button class="ava-button ava-button--primary" data-action="${action}" type="button">${nextLabel}</button></div>`; }
function toolLabel(key) { return INVESTMENT_TOOLS.find(item => item[0] === key)?.[1] || key; }

function scenario3Goals(state) {
  const selected = state.session.scenarioGoals || [];
  return `<div class="triangle-wrap"><div class="goal-triangle" data-selected-count="${selected.length}" aria-label="三個可選特點的三角示意"><svg class="goal-triangle__shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="50,10 9,87 91,87"/></svg>${SCENARIO_GOALS.map(([key,label]) => `<button class="goal-point goal-point--${key} ${selected.includes(key) ? 'is-selected' : ''}" data-action="toggle-goal" data-value="${key}" type="button" aria-pressed="${selected.includes(key)}"><span>${label}</span></button>`).join('')}<div class="triangle-center">${selected.length ? `已選 ${selected.length} 項` : '揀你重視的角色'}</div></div></div><div class="goal-summary" role="status">${goalSummary(selected)}</div><div class="actions"><button class="ava-button ava-button--primary" data-action="continue-goals" type="button" ${selected.length ? '' : 'disabled'}>睇下呢幾個要求點樣取捨 →</button></div>`;
}
function goalSummary(selected) { if (!selected.length) return '你可以揀任何一項、兩項，或者三項。'; const labels = selected.map(key => SCENARIO_GOALS.find(item => item[0] === key)?.[1]); return `你重視：${labels.join(' ＋ ')}。${selected.length === 3 ? '同時追求三者，通常要接受角色之間的取捨。' : '下一步只會針對你揀選的角色來看。'}`; }
function scenario3Tradeoff(state) { const selected = state.session.scenarioGoals || []; const labels = selected.map(key => SCENARIO_GOALS.find(item => item[0] === key)?.[1]); return `<div class="tradeoff-visual" data-combination="${[...selected].sort().join('-')}"><div class="tradeoff-nodes">${SCENARIO_GOALS.filter(([key]) => selected.includes(key)).map(([, label]) => `<div class="tradeoff-node is-selected"><span aria-hidden="true">✓</span>${label}</div>`).join('<span class="tradeoff-join" aria-hidden="true">↔</span>')}</div><div class="tradeoff-line" role="status">${tradeoffMessage(selected)}</div></div><p class="transition-note">未必需要一件工具負責晒所有角色。${selected.length === 3 ? '同時重視三個方向，通常更需要取捨。' : ''}</p><div class="resource-bridge"><div class="resource-card"><span>你重視的特點</span><strong>${labels.join(' ＋ ')}</strong><small>先分清想要的角色；唔代表任何一種工具全面最好。</small></div><div class="bridge-plus" aria-hidden="true">＋</div><div class="resource-card resource-card--new"><span>一個可能的額外角色</span><strong>複利儲蓄安排</strong><small>預先規劃的長期資源；用真實官方數字了解安排。</small></div></div><div class="actions"><button class="ava-button ava-button--primary" data-action="continue-scenario3-to-saving" type="button">用真實複利儲蓄安排數字繼續睇 →</button></div>`; }
function tradeoffMessage(selected) {
  const key = [...selected].sort().join('-');
  return ({
    stability: '偏重穩定／安心：安排通常較重視可預先了解的條件；仍要看條款及風險。',
    flexibility: '偏重靈活性：容易調整或使用的安排，可能改變長期累積的方式。',
    growth: '偏重增長潛力：較多市場參與通常伴隨價值波動。',
    'flexibility-stability': '想兼顧穩定／安心與靈活性：要留意使用時間、產品條款和調整空間之間的取捨。',
    'growth-stability': '想平衡穩定／安心與增長潛力：增長機會與價值波動並存，要看自己可接受的風險。',
    'flexibility-growth': '想兼顧靈活性與增長潛力：需要使用資源時，可能剛好遇上市場波動。',
    'flexibility-growth-stability': '三個方向都重要：單一工具通常難以同時最大化穩定、靈活和增長潛力。'
  })[key] || '先揀你重視的特點，再睇各種資源角色。';
}

function customPage(page) {
  const pageType = page.page_type || 'content';
  const media = normalizeMediaList(page.media, pageType);
  const mediaContent = pageType === MEDIA_TYPES.image ? imageGrid(media) : pageType === MEDIA_TYPES.video ? videoPlayer(media[0]) : '';
  return `<div class="ava-card custom-page-content">${mediaContent}<p class="custom-page-support">${esc(page.content || '這是一頁只在本機保存的對話內容，不會改動官方複利儲蓄安排數據。')}</p><div class="actions"><button class="ava-button ava-button--primary" data-action="next" type="button">繼續 →</button></div></div>`;
}

function imageGrid(media) {
  if (!media.length) return mediaUnavailable();
  return `<div class="ava-media-grid ava-media-grid--${media.length}" aria-label="圖片內容">${media.map(item => mediaCanRender(item) ? `<figure class="ava-media-frame"><img src="${esc(item.cloudFileRef)}" alt="${esc(item.altText || item.title || '複利儲蓄安排圖片')}" loading="lazy"><figcaption>${esc(item.title)}</figcaption></figure>` : mediaUnavailable()).join('')}</div>`;
}
function videoPlayer(media) {
  if (!media || !mediaCanRender(media)) return mediaUnavailable();
  return `<div class="ava-video-frame"><video controls preload="metadata" playsinline src="${esc(media.cloudFileRef)}"></video></div>`;
}
function mediaUnavailable() { return `<div class="ava-media-fallback" role="status"><strong>${mediaFallbackLabel()}</strong><span>請重新連結雲端媒體後再試。</span><button class="ava-button ava-button--subtle" data-action="reconnect-media" type="button">重新連結</button></div>`; }

function p3(state, official, overrides = {}) {
  if (state.session.scenario === 'unified') return unifiedP3(state, official, overrides);
  if (state.session.scenario === 'scenario2' || state.session.scenario === 'scenario3') return p3Scenario(state);
  if (state.session.currentMethod === 'fixed_deposit' || state.session.currentMethod === 'bond') return p3Instrument(state, official);
  const method = official.current_methods?.find(item => item.method_key === state.session.currentMethod);
  const annualContribution = effectiveAnnualContribution(state.session);
  const path = currentPath({ method: state.session.currentMethod, amount: annualContribution, assumptions: state.session.assumptions, projectionYears: 8 });
  const top = `<div class='path-card'><div class='card-kicker'>${esc(method?.display_name || '而家嘅做法')}</div><h2>${esc(method?.visual_title || '同一筆錢，時間耐咗會點？')}</h2><div class='metric-row'><div class='ava-metric'><span class='ava-label'>每年存款安排</span><strong id='p3-annual-contribution-value' class='ava-metric__value'>${money(annualContribution)}</strong><span class='ava-metric__unit'>之後每年再安排的金額</span></div><div class='ava-metric'><span class='ava-label'>8年後現有方法預計有幾多</span><strong id='p3-current-path-value' class='ava-metric__value'>${path.value == null ? '—' : money(path.value)}</strong><span id='p3-current-path-unit' class='ava-metric__unit'>${path.kind === 'known' ? '按現有資料展示' : '按你輸入的假設'}</span></div><div id='p3-current-path-status' class='path-status path-status--${path.kind}'>${esc(path.label)}</div></div></div>`;
  const age = `<label class='ava-label field-inline' for='customer-age'>你而家幾多歲？<input id='customer-age' data-field='currentAge' inputmode='numeric' type='number' min='0' max='120' step='1' value='${state.session.currentAge ?? ''}' placeholder='例如 40' required></label><p class='ava-help'>由目前歲數開始，顯示日後各個時間點的歲數。</p>${state.session.ageError ? '<p class="ava-status ava-status--warning" role="alert">請先輸入目前歲數，時間軸才可以顯示正確歲數。</p>' : ''}`;
  return `${state.session.currentMethod === 'cash' ? '' : top}<div class='ava-card input-card'>${state.session.currentMethod === 'cash' ? age : ''}<div class='input-section input-section--new'><h3>${state.session.currentMethod === 'cash' ? '每年儲蓄' : '之後新增安排'}</h3><label class='ava-label' for='annual-contribution'>之後每年大概安排幾多？</label><div class='money-input'><span>HK$</span><input id='annual-contribution' data-field='annualContribution' data-money-input inputmode='numeric' type='text' value='${inputMoney(state.session.annualContribution)}' placeholder='例如 100000'></div></div>${state.session.currentMethod === 'cash' ? '' : age}${assumptionFields(state)}</div><div class='actions'><button class='ava-button ava-button--primary' data-action='next' type='button'>加入時間後會係點 →</button></div>`;
}
function p3Instrument(state) {
  const isBond = state.session.currentMethod === 'bond';
  const label = isBond ? '債券' : '定期存款';
  const amountLabel = isBond ? '債券金額' : '定期金額';
  const termLabel = isBond ? '距離到期' : '年期';
  return `<div class='ava-card input-card'><label class='ava-label field-inline' for='customer-age'>你而家幾多歲？<input id='customer-age' data-field='currentAge' inputmode='numeric' type='number' min='0' max='120' step='1' value='${state.session.currentAge ?? ''}' placeholder='例如 40' required></label><p class='ava-help'>由目前歲數開始，顯示日後各個時間點的歲數。</p>${state.session.ageError ? '<p class="ava-status ava-status--warning" role="alert">請先輸入目前歲數，時間軸才可以顯示正確歲數。</p>' : ''}<div class='input-section input-section--existing'><h3>${label}資料</h3>${holdingEditor(isBond ? 'bonds' : 'fixedDeposits', label, termLabel, state.session.assumptions?.[isBond ? 'bonds' : 'fixedDeposits'], amountLabel)}</div><div class='input-section input-section--new'><h3>每年儲蓄</h3><label class='ava-label' for='annual-contribution'>之後每年大概儲蓄幾多？</label><div class='money-input'><span>HK$</span><input id='annual-contribution' data-field='annualContribution' data-money-input inputmode='numeric' type='text' value='${inputMoney(state.session.annualContribution)}' placeholder='例如 100000'></div><p class='ava-help'>每年儲蓄是獨立的新增安排，不會自動加入今期${label}到期金額。</p></div><div class='input-section input-section--existing'><h3>目前銀行存款</h3><label class='ava-label' for='existing-deposit'>目前銀行存款金額<div class='money-input'><span>HK$</span><input id='existing-deposit' data-assumption='existing-deposit' data-money-input inputmode='numeric' type='text' value='${inputMoney(state.session.assumptions?.existingDeposit)}' placeholder='例如 200000'></div></label><label class='ava-label field-inline' for='cash-rate'>銀行年息<span><input id='cash-rate' data-assumption='cash-rate' type='number' min='0' step='0.1' value='${esc(state.session.assumptions?.cashRate ?? '')}'> %</span></label><p class='ava-help'>目前銀行存款及每年儲蓄按呢個利息假設計算，與${label}年息分開。</p></div></div><div class='actions'><button class='ava-button ava-button--primary' data-action='next' type='button'>加入時間後會係點 →</button></div>`;
}

function p3Scenario(state) {
  const annualContribution = effectiveAnnualContribution(state.session);
  const context = state.session.scenario === 'scenario2' ? `你原有的 ${(state.session.investmentTools || []).map(toolLabel).map(esc).join(' ＋ ')} 可以保留；而家只輸入另一筆複利儲蓄安排的每年安排。` : '你已經整理好重視的特點；而家可以睇另一筆複利儲蓄安排的實際安排。';
  return `<div class='path-card'><div class='card-kicker'>另一筆預先規劃的資源</div><h2>如果每年安排一筆錢，5 年之後點樣延伸？</h2><div class='ava-metric'><span class='ava-label'>每年存款安排</span><strong id='p3-annual-contribution-value' class='ava-metric__value'>${money(annualContribution)}</strong><span class='ava-metric__unit'>你輸入的金額；未作市場推算</span></div></div><p class='calculation-note'>${context}</p><div class='ava-card input-card'><div class='input-section input-section--new'><h3>之後新增安排</h3><label class='ava-label' for='annual-contribution'>每年大概安排幾多？</label><div class='money-input'><span>HK$</span><input id='annual-contribution' data-field='annualContribution' data-money-input inputmode='numeric' type='text' value='${inputMoney(state.session.annualContribution)}' placeholder='例如 100000'></div></div><label class='ava-label field-inline' for='customer-age'>你而家幾多歲？<input id='customer-age' data-field='currentAge' inputmode='numeric' type='number' min='0' max='120' step='1' value='${state.session.currentAge ?? ''}' placeholder='例如 40' required></label><p class='ava-help'>只用於將時間點翻譯成歲數。</p>${state.session.ageError ? '<p class="ava-status ava-status--warning" role="alert">請先輸入目前歲數，時間軸才可以顯示正確歲數。</p>' : ''}</div><div class='actions'><button class='ava-button ava-button--primary' data-action='next' type='button'>睇下複利儲蓄安排時間線 →</button></div>`;
}
function assumptionFields(state) {
  const assumptions = state.session.assumptions || {};
  if (state.session.currentMethod === 'cash') return `<div class='assumption-group input-section input-section--existing'><h3>目前銀行存款</h3><label class='ava-label' for='existing-deposit'>銀行存款<div class='money-input'><span>HK$</span><input id='existing-deposit' data-assumption='existing-deposit' data-money-input inputmode='numeric' type='text' value='${inputMoney(assumptions.existingDeposit)}' placeholder='例如 500000'></div></label><label class='ava-label field-inline' for='cash-rate'>銀行年息<span><input id='cash-rate' data-assumption='cash-rate' type='number' min='0' step='0.1' value='${esc(assumptions.cashRate ?? '')}'> %</span></label><p class='ava-help'>呢筆係目前已經存落嘅金額，唔係之後每年再安排嘅金額。</p></div>`;
  if (state.session.currentMethod === 'fixed_deposit') return `<div class='input-section input-section--existing'><h3>目前已有資源</h3>${holdingEditor('fixedDeposits', '定期存款', '年期', assumptions.fixedDeposits)}</div>`;
  if (state.session.currentMethod === 'bond') return `<div class='input-section input-section--existing'><h3>目前已有資源</h3>${holdingEditor('bonds', '債券', '距離到期', assumptions.bonds)}</div>`;
  if (state.session.currentMethod === 'investment') return field('customer-return-rate', '客戶假設年回報', assumptions.returnRate ?? '', '%');
  if (state.session.currentMethod === 'long_term') return field('existing-value', '現有安排金額', assumptions.existingValue ?? '', 'HK$');
  return '';
}

function holdingEditor(method, label, termLabel, holdings, amountLabel = method === 'bond' ? '債券金額' : '定期金額') {
  const items = Array.isArray(holdings) && holdings.length ? holdings : [{ id: `${method}-1`, principal: null, termYears: null, annualRate: null }];
  return `<div class='holding-editor' data-holding-method='${method}'><p class='ava-label'>${label}</p>${items.map((item, index) => `<div class='holding-card'><label class='ava-label'>${amountLabel}<div class='money-input'><span>HK$</span><input data-holding-method='${method}' data-holding-index='${index}' data-holding-field='principal' data-money-input inputmode='numeric' type='text' min='0' step='1000' value='${inputMoney(item.principal)}' placeholder='例如 300000'></div></label><label class='ava-label field-inline'>${termLabel}<span><input data-holding-method='${method}' data-holding-index='${index}' data-holding-field='termYears' type='number' min='0' step='1' value='${esc(item.termYears ?? '')}' placeholder='例如 2'> 年</span></label><label class='ava-label field-inline'>年息<span><input data-holding-method='${method}' data-holding-index='${index}' data-holding-field='annualRate' type='number' min='0' step='0.1' value='${esc(item.annualRate ?? '')}' placeholder='例如 3.5'> %</span></label>${index > 0 ? `<button class='ava-button ava-button--subtle holding-remove' data-action='remove-holding' data-holding-method='${method}' data-holding-index='${index}' type='button'>移除</button>` : ''}</div>`).join('')}<button class='ava-button ava-button--secondary' data-action='add-holding' data-holding-method='${method}' type='button'>＋ 新增</button></div>`;
}
function field(id, label, value, suffix) {
  const moneyField = suffix === 'HK$';
  return `<label class='ava-label field-inline' for='${id}'>${label}<span><input id='${id}' data-assumption='${id}' ${moneyField ? "data-money-input inputmode='numeric' type='text'" : "type='number'"} min='0' step='${moneyField ? '1000' : '0.1'}' value='${moneyField ? inputMoney(value) : esc(value)}'> ${suffix}</span></label>`;
}
function currentMethodBreakdown(current) {
  if (current.breakdown?.existingDepositFutureValue != null) return `<div class='current-method-breakdown'><div><span>現有存款增長後</span><strong>${money(current.breakdown.existingDepositFutureValue)}</strong></div><div><span>＋ 之後每年安排累積</span><strong>${money(current.breakdown.futureAnnualValue)}</strong></div><small>${esc(current.breakdown.label)}</small></div>`;
  if (!current.details?.length) return '';
  return `<div class='current-method-breakdown'>${current.details.map(item => `<div><span>${item.matured ? '已到期資金' : '現有本金'}</span><strong>${money(item.value)}</strong></div>`).join('')}</div>`;
}


function p4BankAllocationView(fair, existingDeposit, selectedYear) {
  const annualPrincipal = fair?.bankAnnualPrincipal ?? null;
  const firstFive = fair?.savingContributionPrincipal ?? null;
  const remaining = annualPrincipal == null || firstFive == null ? null : Math.max(0, annualPrincipal - firstFive);
  const totalPrincipal = fair?.bankPrincipal ?? null;
  const pct = annualPrincipal > 0 && firstFive != null ? Math.max(0, Math.min(100, firstFive / annualPrincipal * 100)) : 0;
  const bankTotal = fair?.bankTotal ?? null;
  const savingTotal = fair?.savingTotal ?? null;
  const difference = bankTotal != null && savingTotal != null ? savingTotal - bankTotal : null;
  return '<section class="p4-visual-story" data-p4-design="bank">'
    + '<div class="p4-common-principal"><span>同樣投入本金 · 第' + selectedYear + '年</span><strong>' + money(totalPrincipal) + '</strong><div class="p4-principal-explanation"><span>目前銀行存款 ' + money(existingDeposit) + ' ＋ 持續存款 ' + money(annualPrincipal) + '</span> <details class="p4-help"><summary aria-label="了解持續存款計算方法">?</summary><p>持續存款 = 每年儲蓄 × 所選年期；加上目前銀行存款，就是同樣投入本金。實際結果會因假設利率及時間而有所不同。</p></details></div></div>'
    + '<div class="p4-split-bars"><div class="p4-bar-title"><strong>維持銀行存款</strong><strong>' + money(annualPrincipal) + '</strong></div><div class="p4-colored-bar"><span class="p4-color-bank" style="width:100%"></span></div>'
    + '<div class="p4-bar-title"><strong>複利儲蓄</strong><strong>' + money(annualPrincipal) + '</strong></div><div class="p4-colored-bar"><span class="p4-color-saving" style="width:' + pct + '%"></span><span class="p4-color-bank" style="width:' + (100-pct) + '%"></span></div>'
    + '<p class="p4-bar-key"><span><i class="p4-key-saving"></i>首5年複利儲蓄 ' + money(firstFive) + '</span><span><i class="p4-key-bank"></i>其後銀行存款 ' + money(remaining) + '</span></p></div>'
    + '<div class="p4-simple-outcomes"><div class="p4-simple-outcome"><span>維持現有安排</span><strong>' + money(bankTotal) + '</strong></div><div class="p4-simple-outcome p4-simple-outcome--saving"><span>複利儲蓄</span><strong>' + money(savingTotal) + '</strong></div></div>'
    + '<div class="p4-total-difference"><span>第' + selectedYear + '年模擬差額</span><strong' + (difference > 0 ? ' class="p4-difference-positive"' : '') + '>' + (difference > 0 ? '+' : '') + money(difference) + '</strong></div>'
    + (savingTotal == null ? '<p class="p4-small-caveat">呢個年份未有可用官方價值，未能計算儲蓄結果及差額。</p>' : '')
    + '<p class="p4-small-caveat">同一筆本金，不同安排，未來可能帶來不同效果。銀行部分按假設利率計算；複利儲蓄只採用該年已有官方價值，非保證回報不能視作確定。</p></section>';
}
function p4MaturityTimeView(method, current, fair, selectedYear, holdings) {
  const kind = method === 'bond' ? '債券' : '定期';
  const details = current?.details || [];
  const maturityRows = details.length ? details.map((item, i) =>
    '<div class="p4-known-maturity"><span>' + (details.length > 1 ? '第' + (i + 1) + '筆' : '今期') + kind + ' · ' + esc(item.termYears) + '年 · ' + pct(item.annualRate) + '</span><strong>' + money(item.value) + '</strong></div>'
  ).join('') : '<p>尚未輸入今期' + kind + '資料。</p>';
  const completeHoldings = Array.isArray(holdings) && holdings.length > 0 && holdings.every(item => ['principal', 'termYears', 'annualRate'].every(key => item[key] != null && item[key] !== '' && Number.isFinite(Number(item[key])) && Number(item[key]) >= 0));
  const principal = completeHoldings ? current?.principal : null;
  const annual = fair?.bankAnnualPrincipal;
  const saving = fair?.savingContributionPrincipal;
  const fixedTotal = principal != null && annual != null ? principal + annual : null;
  const laterAnnual = annual == null || saving == null ? null : Math.max(0, annual - saving);
  const fraction = (amount, denominator) => denominator > 0 ? Math.max(0, Math.min(100, amount / denominator * 100)) : 0;
  // The bars have different principal bases: fixed-deposit + annual deposits versus
  // annual deposits allocated to Saving / later bank only. Never add the FD to Saving.
  const fixedBar = fixedTotal != null && fixedTotal > 0
    ? '<div class="p4-maturity-lane"><div class="p4-bar-title"><strong>' + kind + '</strong><strong>' + money(fixedTotal) + '</strong></div><div class="p4-colored-bar" role="img" aria-label="' + kind + '本金加每年儲蓄本金"><span class="p4-color-instrument" style="width:' + fraction(principal, fixedTotal) + '%"></span><span class="p4-color-bank" style="width:' + fraction(annual, fixedTotal) + '%"></span></div></div>'
    : '<p class="p4-small-caveat">輸入' + kind + '資料及每年儲蓄後，可查看' + kind + '本金安排。</p>';
  const savingBar = annual != null && annual > 0 && saving != null && laterAnnual != null
    ? '<div class="p4-maturity-lane"><div class="p4-bar-title"><strong>複利儲蓄</strong><strong>' + money(annual) + '</strong></div><div class="p4-colored-bar" role="img" aria-label="首5年複利儲蓄本金及其後每年銀行儲蓄本金；不包含定期或債券本金"><span class="p4-color-saving" style="width:' + fraction(saving, annual) + '%"></span><span class="p4-color-bank" style="width:' + fraction(laterAnnual, annual) + '%"></span></div></div>'
    : '<p class="p4-small-caveat">輸入每年儲蓄後，可查看複利儲蓄及其後存款分配。</p>';
  const bars = fixedBar + savingBar;
  return '<section class="p4-visual-story p4-maturity-story" data-p4-design="maturity">'
    + '<h2>同一筆資金，不同安排</h2><p>加入不同安排，未來可能帶來不同效果。</p>'
    + '<div class="p4-maturity-current"><span class="card-kicker">今期' + kind + ' · 現有條款</span>' + maturityRows + '</div>'
    + bars

    + '<p class="p4-small-caveat">兩條分配圖的本金計算範圍不同，並非回報比較。</p>'
    + '<div class="p4-total-difference"><span>第' + selectedYear + '年模擬差額</span><strong>—</strong></div>'
    + '<p class="p4-small-caveat">' + kind + '到期後息率及再投資條件未知，未能計算未來差額。複利儲蓄只採用已有官方價值，實際條款及非保證項目可能影響結果。</p></section>';
}

function p4(state, official, overrides = {}) {
  if (state.session.scenario === 'unified') return unifiedP4(state, official, overrides);
  const years = supportedYears(official, 'none');
  const selectedYear = years.includes(state.session.policyYear) ? state.session.policyYear : years[0];
  const selectedAge = ageAtPolicyYear(state, selectedYear);
  const timeline = ageYearRail({ id: 'comparison-time-rail', items: years.map(year => ({ year })), selected: selectedYear, state });
  if (state.session.scenario === 'scenario2' || state.session.scenario === 'scenario3') return p4Scenario(state, official, selectedYear, timeline);
  const saving = calculateSavingPortfolio({ session: state.session, overallPolicyYear: selectedYear, official });
  const annualContribution = effectiveAnnualContribution(state.session);
  const maturityMethod = state.session.currentMethod === 'fixed_deposit' || state.session.currentMethod === 'bond';
  const current = maturityMethod ? null : currentPath({ method: state.session.currentMethod, amount: annualContribution, assumptions: state.session.assumptions, projectionYears: selectedYear });
  const horizon = `${selectedAge == null ? '—' : `${selectedAge}歲`} · 第 ${selectedYear} 年`;
  const method = official.current_methods?.find(item => item.method_key === state.session.currentMethod);
  const methodName = method?.display_name || '現有方法';
  const existingDeposit = normalizeMoneyValue(state.session.assumptions?.existingDeposit);
  const currentExisting = maturityMethod ? null : existingDeposit ?? (current.details?.reduce((sum, item) => sum + (normalizeMoneyValue(item.principal) || 0), 0) || null);
  const fair = state.session.currentMethod === 'cash' || maturityMethod
    ? calculateFairPrincipalComparison({ existingDeposit, cashRate: state.session.assumptions?.cashRate, annualContribution, projectionYears: selectedYear, official })
    : null;
  const resource = maturityMethod
    ? calculateExistingResourceProjection({ existingDeposit, cashRate: state.session.assumptions?.cashRate, annualContribution, projectionYears: selectedYear })
    : null;
  const currentRows = maturityMethod ? '' : fair
    ? comparisonRows({ existingLabel: '現有存款', existingValue: existingDeposit == null ? null : fair.bankExistingPrincipal, annualArrangement: fair.bankAnnualPrincipal, growth: fair.bankGrowth, total: fair.bankTotal })
    : comparisonRows({ existingLabel: '現有資源', existingValue: currentExisting, annualArrangement: annualContribution, growth: growthAbovePrincipal(current.value, (currentExisting || 0) + (annualContribution || 0)), total: current.value });
  const savingRows = fair
    ? comparisonRows({ existingLabel: '現有存款', existingValue: fair.savingBankPrincipal, annualArrangement: fair.savingContributionPrincipal, growth: fair.savingGrowth, total: fair.savingTotal, annualLabel: maturityMethod ? '5年安排' : '每年安排' })
    : comparisonRows({ existingLabel: '現有存款', existingValue: saving.totalContribution, annualArrangement: annualContribution, growth: saving.complete ? growthAbovePrincipal(saving.available ? saving.futureValue : null, saving.totalContribution || 0) : null, total: saving.available ? saving.futureValue : null });
  const currentCard = maturityMethod
    ? instrumentP4Card({ method: state.session.currentMethod, methodName, current: currentInstrumentSummary({ method: state.session.currentMethod, assumptions: state.session.assumptions }), resource, fair, selectedYear, existingDeposit, cashRate: state.session.assumptions?.cashRate })
    : `<div class='resource-card resource-card--current p4-comparison-card'><span class='card-kicker'>現有方法 · ${esc(methodName)}</span>${currentRows}${expandableBreakdown('current', fair ? bankBreakdown(fair, null, existingDeposit, state.session.assumptions?.cashRate, selectedYear) : `<p>${esc(current.label || '資料不足，未能計算。')}</p>${detailRow('顯示總額', current.value)}`)}<small>${esc(current.label || '按目前輸入資料展示。')}</small></div>`;
  const savingCard = `<div class='resource-card resource-card--new p4-comparison-card'><span class='card-kicker'>複利儲蓄安排</span>${savingRows}${expandableBreakdown('saving', fair ? savingBreakdown(fair, existingDeposit, state.session.assumptions?.cashRate, selectedYear) : portfolioBreakdown(saving, selectedYear))}<small>${saving.available ? '按官方已有數值展示，沒有插值。' : esc(saving.message)}</small></div>`;
  if (state.session.currentMethod === 'cash' || maturityMethod) {
    const visual = maturityMethod
      ? p4MaturityTimeView(state.session.currentMethod, currentInstrumentSummary({ method: state.session.currentMethod, assumptions: state.session.assumptions }), fair, selectedYear, state.session.assumptions?.[state.session.currentMethod === 'bond' ? 'bonds' : 'fixedDeposits'])
      : p4BankAllocationView(fair, existingDeposit, selectedYear);
    return `<div class='comparison-intro'><strong>以 ${horizon} 探索時間</strong></div><div class='time-bar-card timeline-rail-card'><div class='time-bar-heading'><span>向左右探索時間</span><span>左右滑動查看更多</span></div>${timeline}</div>${visual}<div class='actions'><button class='ava-button ava-button--primary' data-action='next' type='button'>了解點樣運作 →</button></div>`;
  }
  return `<div class='comparison-intro'><strong>以 ${horizon} 作比較</strong></div><div class='time-bar-card timeline-rail-card'><div class='time-bar-heading'><span>向左右探索時間</span><span>左右滑動查看更多</span></div>${timeline}</div><div class='comparison-stack p4-simple-comparison'>${currentCard}<div class='plus'>對比</div>${savingCard}</div><p class='calculation-note'>現有資源及新增安排分開展示；複利儲蓄安排只使用官方已有數值。</p><div class='actions'><button class='ava-button ava-button--primary' data-action='next' type='button'>了解點樣運作 →</button></div>`;
}
function p4Scenario(state, official, selectedYear, timeline) {
  const saving = calculateSavingPortfolio({ session: state.session, overallPolicyYear: selectedYear, official });
  return `<div class="comparison-intro">另外建立一筆複利儲蓄安排<br><span>時間行落去會點？</span></div><div class="time-bar-card timeline-rail-card"><div class="time-bar-heading"><span>向左右探索時間</span><span>左右滑動查看更多</span></div>${timeline}</div><div class="resource-card resource-card--new"><span class="card-kicker">複利儲蓄安排 · ${saving.phases.length} 期安排</span><strong>${saving.available ? money(saving.futureValue) : '—'}</strong><span>${saving.available ? `到第 ${selectedYear} 年 · 按官方已知數據` : esc(saving.message)}</span>${expandableBreakdown('saving', portfolioBreakdown(saving, selectedYear))}</div><p class="calculation-note">只展示複利儲蓄安排的官方已知價值；沒有為現有工具或偏好虛構回報。</p><div class="actions"><button class="ava-button ava-button--primary" data-action="next" type="button">了解點樣運作 →</button></div>`;
}

function p5(state, official) {
  if (state.session.scenario !== 'unified') return legacyP5(state, official);
  const phases = activeSavingPhases(state.session);
  const cards = savingPhaseCards(phases, state);
  return `<div class="phase-journey">${cards}</div>${phases.length < 3 ? `<div class="actions phase-add"><button class="ava-button ava-button--secondary" data-action="add-saving-phase" type="button">${phases.length === 1 ? '＋ 新增第二份' : '＋ 新增第三份'}</button></div>` : ''}<div class="actions"><button class="ava-button ava-button--primary" data-action="next" type="button">查看累積效果 →</button></div>`;
}

function savingPhaseCards(phases, state) {
  const cards = phases.map(phase => {
    const amount = Number(phase.annualContribution);
    const total = Number.isFinite(amount) && amount > 0 ? amount * 5 : null;
    const names = ['第一份','第二份','第三份'];
    const label = names[phase.id-1];
    const age = getCustomerAge(state);
    const period = age == null ? `第 ${phase.offset+1} 至 ${phase.offset+5} 年` : `由 ${age+phase.offset} 歲至 ${age+phase.offset+5} 歲`;
    const amountControl = `<div class='money-input phase-amount-input'><span>HK$</span><input data-phase-annual='${phase.id}' data-money-input inputmode='numeric' type='text' value='${inputMoney(amount)}' placeholder='例如 80000' aria-label='${label}每年安排'></div>`;
    return `<section class='ava-card saving-phase' data-saving-phase='${phase.id}'><div class='phase-heading'><h2>${label} 複利戶口</h2>${phase.id > 1 ? `<button class='ava-button ava-button--subtle' data-action='remove-saving-phase' data-phase-id='${phase.id}' type='button'>${phase.id === 2 && phases.length === 3 ? '收起第二、三份' : `收起${label}`}</button>` : ''}</div><div class='phase-flow'><div class='phase-step'><span class='phase-step-number'>1</span><div><span>每年安排</span>${amountControl}</div></div><div class='phase-flow-arrow' aria-hidden='true'>↓</div><div class='phase-step'><span class='phase-step-number'>2</span><div><span>${period}</span><small>連續 5 年的安排時間</small></div></div><div class='phase-flow-arrow' aria-hidden='true'>↓</div><div class='phase-step'><span class='phase-step-number'>3</span><div><span>5年總投入</span><strong data-phase-total='${phase.id}'>${money(total)}</strong></div></div></div></section>`;
  }).join('<div class="phase-arrow" aria-hidden="true">↓</div>');
  return cards;
}

function ageYearRail({ id, items, selected, state, action = 'select-year', context = '', selectedStrategy = null }) {
  if (!items.length) return '<p class="ava-status ava-status--warning">未有可用時間點。</p>';
  // Selection is deliberately excluded. Changed page/age/options/strategy is a new control.
  const scrollContext = JSON.stringify([state.pageId, getCustomerAge(state), action, context, items.map(item => [item.value ?? item.year, item.strategyCode || ''])]);
  return `<div id="${id}" class="timeline-rail" data-scroll-context="${esc(scrollContext)}" role="listbox" aria-label="年齡及 policy year">${items.map(item => {
    const age = ageAtPolicyYear(state, item.year);
    const isSelected = item.strategyCode ? item.strategyCode === selectedStrategy : item.year === selected;
    const strategy = item.strategyCode ? ` data-strategy-code="${esc(item.strategyCode)}"` : '';
    return `<button class="timeline-rail__item ${isSelected ? 'is-selected' : ''}" type="button" role="option" aria-selected="${isSelected}" data-action="${action}" data-value="${item.value ?? item.year}"${strategy}${item.phaseId ? ` data-phase-id="${item.phaseId}"` : ''}><strong>${item.strategyCode === 'none' ? '自動滾存' : age == null ? '—' : `${age}歲`}</strong><small>${item.strategyCode === 'none' ? '不提取' : `第 ${item.localYear ?? item.year}年${item.strategyCode ? '開始' : ''}`}</small></button>`;
  }).join('')}</div>`;
}

function p6(state, official) {
  if (state.session.scenario === 'unified') return unifiedComparison(state, official);
  const years = supportedYears(official, 'none');
  const selectedYear = years.includes(state.session.policyYear) ? state.session.policyYear : years[0];
  const result = calculateSavingPortfolio({ session: state.session, overallPolicyYear: selectedYear, official });
  const timeline = ageYearRail({ id: 'accumulation-time-rail', items: years.map(year => ({ year })), selected: selectedYear, state });
  const age = ageAtPolicyYear(state, selectedYear);
  return `<div class="anchor-metric"><span>截至呢個時間點已安排 · ${age == null ? '—' : `${age}歲`} · 第${selectedYear}年</span><strong>${money(result.totalContribution)}</strong><small>按各期實際供款時間計算</small></div><div class="time-bar-card timeline-rail-card"><div class="time-bar-heading"><span>向左右探索年齡</span><span>左右滑動查看更多</span></div>${timeline}</div><div class="result-card"><span class="card-kicker">複利儲蓄安排價值 · ${age == null ? '—' : `${age}歲`}</span><strong>${result.available ? money(result.futureValue) : '—'}</strong><span>${result.available ? `目前先顯示已有官方數值的 ${result.availablePhaseCount} 期${result.unavailablePhaseCount ? '；其他已開始期數稍後再看' : ''}` : esc(result.message)}</span></div>${state.session.scenario === 'unified' ? '<p class="calculation-note">以上為官方總值，包含保證及非保證利益；實際利益以產品文件為準。</p>' : ''}<div class="actions"><button class="ava-button ava-button--secondary" data-action="next" type="button">探索使用方式 →</button></div>`;
}
function goalCopy(official, id, fallback) {
  return (journeyRecord(official,id)?.subject || fallback).replaceAll('預期','期望');
}
function comparisonGoalBar({title,value,goal,kind,official,maxValue}) {
  const known = value != null && Number.isFinite(value), hasGoal = goal != null && Number.isFinite(goal);
  const max = Math.max(maxValue ?? 0, known ? value : 0, hasGoal ? goal : 0, 1);
  const width = known ? Math.max(0,Math.min(100,value/max*100)) : 0;
  const base = known && hasGoal ? Math.min(width,Math.max(0,goal/max*100)) : width;
  const marker = hasGoal && goal > 0 ? Math.min(100,goal/max*100) : null;
  const gap = known && hasGoal ? value-goal : null;
  const caption = gap == null ? '' : gap > 0 ? `${esc(goalCopy(official,'p09-gap-over','超出期望'))} +${money(gap)}` : gap === 0 ? esc(goalCopy(official,'p09-gap-met','達到期望')) : `${esc(goalCopy(official,'p09-gap-short','距離期望相差'))} ${money(-gap)}`;
  return `<article class="outcome-card comparison-${kind}"><h3>${savingPlanText(title)}</h3><strong>${known ? money(value) : '—'}</strong>${known ? `<div class="goal-bar" role="img" aria-label="${esc(title)} ${money(value)}${hasGoal ? `，期望 ${money(goal)}` : ''}"><div class="goal-bar-track"><span class="goal-bar-base" style="width:${base}%"></span><span class="goal-bar-surplus" style="width:${Math.max(0,width-base)}%"></span>${marker == null ? '' : `<i class="goal-bar-marker" style="left:${marker}%"></i>`}</div><div class="goal-bar-caption">${caption}</div></div>` : ''}</article>`;
}
// A common scale keeps the cash, fixed deposit and policy portions comparable.
function accountGoalBar({title,value,goal,kind,official,maxValue,fixed=0,plan=0}) {
  const html=comparisonGoalBar({title,value,goal,kind,official,maxValue});
  if (value==null || !Number.isFinite(value)) return html;
  const cash=Math.max(0,value-(fixed||0)-(plan||0));
  const segments=[['cash','銀行存款',cash],['fixed','現有定期',fixed||0],['plan','Saving Plan',plan||0]].filter(x=>x[2]>0);
  const scale=Math.max(maxValue||0,goal||0,value,1);
  const spans=segments.map(([key,label,amount])=>`<span class="account-segment account-segment--${key}" style="width:${amount/scale*100}%"></span>`).join('');
  const legend=segments.map(([key,label,amount])=>`<span><i class="account-segment--${key}"></i>${key === 'plan' ? savingPlanText(label) : esc(label)} ${money(amount)}</span>`).join('');
  return html.replace(/<span class="goal-bar-base"[^>]*><\/span><span class="goal-bar-surplus"[^>]*><\/span>/,spans)
    .replace('</article>',`<div class="account-legend">${legend}</div></article>`);
}
function comparisonModeControl(state, official) {
  const selected = state.session.comparisonStrategy || 'none';
  const hasIncome = phaseStrategyChoices(official).some(p => p.strategy_code !== 'none');
  return `<div class="comparison-mode" role="group" aria-label="顯示安排"><button type="button" data-action="comparison-mode" data-value="auto" aria-pressed="${selected === 'none'}">${esc(journeyRecord(official,'p09-auto')?.subject || '自動滾存')}</button><button type="button" data-action="comparison-mode" data-value="income" aria-pressed="${selected !== 'none'}" ${hasIncome ? '' : 'disabled'}>${esc(journeyRecord(official,'p09-passive')?.subject || '被動收入')}</button></div>`;
}

// Native disclosures keep one comparison visible at a time.
function comparisonDisclosure(id, title, content, open, pageId) {
  return `<details class="comparison-disclosure" name="comparison-${esc(pageId)}" data-comparison-panel="${id}" ${open ? 'open' : ''}><summary>${title}</summary><div class="comparison-disclosure-body">${content}</div></details>`;
}

function arrangementDifference(bank, saving) {
  if (bank == null || saving == null || !Number.isFinite(bank) || !Number.isFinite(saving))
    return '<div class="comparison-difference"><span>兩個安排相差</span><strong>未有完整資料</strong></div>';
  const gap=saving-bank;
  return `<div class="comparison-difference"><span>兩個安排相差</span><strong>${gap>0?'+':gap<0?'−':''}${money(Math.abs(gap))}</strong></div>`;
}
function receivedTotalComparison(bank,saving,received) {
  if (bank==null || saving==null || received==null) return '';
  const total=saving+received, gap=total-bank;
  const difference=gap===0 ? '與只放銀行相同' : '較只放銀行 '+(gap>0 ? '多 ' : '少 ')+money(Math.abs(gap));
  return `<div class="comparison-difference"><span>${savingPlanText('Saving Plan 安排 · 戶口價值＋累積已領取')}</span><strong>${money(total)}</strong></div><p>${difference}。已領取金額按原額合計。</p>`;
}

// Keep the selected return scenario's breakdown separate from the goal bars.
function savingReturnDetails(state, official, entries, passive) {
  const label=(id,fallback)=>journeyRecord(official,'return-detail-'+id)?.subject || fallback;
  const signed=value=>value==null ? '—' : (value<0 ? '−' : '')+money(Math.abs(value));
  const sections=entries.map(entry=>{
    const {id,year,offset=0,annual,code}=entry;
    const start=Number(official?.strategies?.find(s=>s.strategy_code===code)?.start_year)||0;
    const years=[...new Set(supportedYears(official,'none'))].filter(y=>y>0 && y<=year).sort((a,b)=>a-b);
    const rows=years.map(y=>{
      const active=passive && start>0 && y>=start;
      const result=calculateOfficial({annualContribution:annual,policyYear:y,strategyCode:active?code:'none',official});
      if(!result.available) return '';
      const paid=Number(annual)*Math.min(5,y), value=result.remainingValue;
      const received=active?result.cumulativeUsed:0, income=active?result.annualUsable:0;
      const age=ageAtPolicyYear(state,offset+y);
      return `<tr ${y===year?'class="is-selected"':''}><th scope="row">${age==null?'':age+' 歲 · '}第 ${y} 年</th><td>${money(paid)}</td><td>${money(value)}</td>${passive?`<td>${money(income)}</td><td>${money(received)}</td>`:''}<td>${signed(value+received-paid)}</td></tr>`;
    }).join('');
    const headings=[label('paid','累積供款'),label('value','當時戶口價值'),...(passive?[label('annual','每年可領取'),label('cumulative','累積已領取')]:[]),label('growth','累積增長')];
    return `<section class="return-detail-part">${entries.length>1?`<h3>${['第一份','第二份','第三份'][id-1]}</h3>`:''}
      ${rows?`<div class="return-table-scroll" tabindex="0" aria-label="累積回報表"><table class="return-table"><thead><tr><th scope="col">時間</th>${headings.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`:'<p>暫未有可顯示嘅官方年份資料。</p>'}
      ${passive?'<small>累積增長＝當時戶口價值＋累積已領取－累積供款。</small>':'<small>累積增長＝當時戶口價值－累積供款。</small>'}
    </section>`;
  }).join('');
  return `<details class="comparison-disclosure return-details" data-return-details="${passive ? 'income' : 'auto'}"><summary>${esc(label('title','回報明細'))} · ${passive?'被動收入':'自動滾存'} · 累積表</summary><div class="comparison-disclosure-body">${sections || '<p>暫未有可顯示嘅回報資料。</p>'}</div></details>`;
}

function appreciationPage(state, official) {
  const goal=normalizeMoneyValue(state.session.targetCapital);
  return `<section class="appreciation-card"><h2>回想你最欣賞嘅地方</h2><p>${goal==null?'你期望嘅未來生活':money(goal)+' · 期望總金額'}</p></section>
    <div class="actions"><button class="ava-button ava-button--primary" data-action="next" type="button">繼續 →</button></div>`;
}

function summaryPickerView(state, official) {
  const picker=state.summaryPicker, codes=customerSummaryCodes(state.session,official);
  const years=customerSummaryPickerYears(state.session,official,codes);
  const chosen=picker?.years || [];
  return `<section class="summary-picker"><div class="eyebrow">客戶頁設定</div><h1>選擇客戶頁時間點</h1>
    <p>最多選 4 個時間點。按 Google Sheet 有記錄嘅保單年顯示，銀行同各份 Saving Plan 按同一時間比較。</p>
    <p role="status">已選 ${chosen.length} / 4 個。取消已選項目即可更換。</p>
    <div class="summary-picker-years">${years.map(y=>{
      const age=ageAtPolicyYear(state,y), selected=chosen.includes(y);
      return `<button type="button" data-action="pick-summary-year" data-value="${y}" aria-pressed="${selected}" ${chosen.length>=4&&!selected?'disabled':''}>${age==null?'':age+' 歲 · '}第 ${y} 年</button>`;
    }).join('') || '<p>未有足夠共同官方年份可供選擇。</p>'}</div>
    <div class="actions"><button class="ava-button ava-button--secondary" data-action="cancel-summary-picker" type="button">返回</button>
    <button class="ava-button ava-button--primary" data-action="confirm-summary-picker" type="button" ${chosen.length?'':'disabled'}>確認並查看客戶頁 →</button></div></section>`;
}

function unifiedComparison(state, official) {
  if (state.pageId === 'P12') return independentComparison(state, official);
  const session=state.session, years=supportedYears(official,'none');
  const year=years.includes(session.policyYear) ? session.policyYear : years[0];
  const phases=activeSavingPhases(session);
  const selected=session.comparisonStrategy || 'none';
  const points=phaseStrategyChoices(official).filter(x=>x.strategy_code!=='none');
  const comparisonSession=state.pageId === 'P6' ? {...session,savingPhases:(session.savingPhases || []).filter(p=>p.id===1)} : session;
  const fair=compareAtYear({session:comparisonSession,year,official,strategyCode:selected});
  const totalGoal=normalizeMoneyValue(session.targetCapital), incomeGoal=normalizeMoneyValue(session.targetMonthly);
  const goalLabel=totalGoal == null ? '未輸入期望總金額' : `期望 ${money(totalGoal)}`;
  const max=Math.max(fair.bank ?? 0, fair.saving ?? 0, totalGoal ?? 0, 1);
  const text=(id,fallback)=>esc(journeyRecord(official, id)?.subject || fallback);
  const rawTitle=(id,fallback)=>journeyRecord(official,id)?.subject || fallback;
  const bar=(title,value,kind,goal=totalGoal,scale=max)=>comparisonGoalBar({title,value,kind,goal,official,maxValue:scale});
  const passiveMode = selected !== 'none';
  const withdrawal = fair.withdrawalComparison;
  const startChoices = passiveMode ? `<div class="income-start-options"><span>開始領取年齡</span><div class="strategy-grid">${points.map(p=>{
    const age=ageAtPolicyYear(state,p.policyYear);
    return `<button type="button" class="strategy-card ${selected===p.strategy_code?'is-selected':''}" data-action="v150-strategy" data-value="${esc(p.strategy_code)}" aria-pressed="${selected===p.strategy_code}">${age == null ? `第 ${esc(p.policyYear)} 年` : `${age} 歲`}</button>`;
  }).join('')}</div></div>` : '';
  const incomeValue = fair.incomeAvailable ? fair.annualUsable / 12 : null;
  const incomeScale = Math.max(incomeValue ?? 0, incomeGoal ?? 0, 1);
  const incomePanel = passiveMode ? `<div class="income-goal-label">期望每月收入 <strong>${money(incomeGoal)}</strong></div>${comparisonGoalBar({title:'Saving Plan · 每月收入等值',value:incomeValue,goal:incomeGoal,kind:'saving',official,maxValue:incomeScale})}${fair.incomeAvailable ? `<p>每年可領取 ${money(fair.annualUsable)} · 累積領取 ${fair.withdrawalYears} 年，共 ${money(fair.cumulativeUsed)}</p>` : `<p>${esc(fair.incomeReason || '所選年份未有完整官方領取數值。')}</p>`}<small>每月等值按年領金額除以 12，實際領取按產品安排。</small>` : '';
  const bankValue = fair.bank;
  const savingValue = passiveMode ? withdrawal?.savingRemaining ?? null : fair.saving;
  const scale = Math.max(bankValue ?? 0,savingValue ?? 0,totalGoal ?? 0,1);
  const difference = bankValue != null && savingValue != null ? savingValue-bankValue : null;
  const detailPhase=activeSavingPhases(comparisonSession)[0];
  const details=savingReturnDetails(state,official,detailPhase ? [{
    id:detailPhase.id,year,offset:detailPhase.offset,annual:detailPhase.annualContribution,code:selected,
    value:passiveMode ? (fair.incomeAvailable ? withdrawal?.savingPlanValue ?? null : null) : fair.savingPlanValue ?? null,
    income:fair.incomeAvailable ? fair.annualUsable : null,cumulative:fair.incomeAvailable ? fair.cumulativeUsed : null
  }] : [],passiveMode);
  const phaseSummary = state.pageId === 'P12' ? `<div class="phase-summary-grid">${phases.map(p=>`<div class="outcome-card"><h3>${['第一份','第二份','第三份'][p.id-1]}</h3><strong>${money(p.annualContribution == null ? null : p.annualContribution * 5)}</strong></div>`).join('')}</div>` : '';
  return `${phaseSummary}${startChoices}<div class="time-bar-card timeline-rail-card"><div class="time-bar-heading"><span>觀察年齡</span></div>${ageYearRail({id:'withdrawal-explore-rail',items:years.map(year=>({year})),selected:year,state})}</div>${session.targetYearFallback ? `<p class="calculation-note">${esc(session.targetYearFallback)}</p>` : ''}${passiveMode ? comparisonDisclosure('income','被動收入',incomePanel,true,state.pageId) : ''}
  ${comparisonDisclosure('goal',text('p09-target','你期望要到達的目標'),`<section class="gap-comparison"><strong>${goalLabel}</strong>${passiveMode ? '<p class="calculation-note">銀行未提取收入；Saving Plan 顯示領取後戶口價值。</p>' : ''}<div class="outcome-grid v150-target-bars">${accountGoalBar({title:rawTitle('p09-bank','只放銀行'),value:bankValue,kind:'bank',goal:totalGoal,official,maxValue:scale,fixed:existingFixedValue(session,year)})}${accountGoalBar({title:rawTitle('p09-bank-saving','銀行＋Saving Plan'),value:savingValue,kind:'saving',goal:totalGoal,official,maxValue:scale,fixed:existingFixedValue(session,year),plan:passiveMode?withdrawal?.savingPlanValue:fair.savingPlanValue})}</div>${difference == null ? '' : `<div class="comparison-difference"><span>兩個安排相差</span><strong>${difference > 0 ? '+' : difference < 0 ? '−' : ''}${money(Math.abs(difference))}</strong></div>`}${passiveMode ? receivedTotalComparison(bankValue,savingValue,fair.cumulativeUsed) : ''}${!passiveMode && fair.reason ? `<p>${esc(fair.reason)}</p>` : ''}${passiveMode && withdrawal?.missingPhases ? `<p>部分份數未有對應官方戶口價值。已知部分合計 ${money(withdrawal.knownSavingValue)}，未能顯示完整總額及差距。</p>` : ''}${passiveMode && !withdrawal ? '<p>未有完整官方數值，暫未能比較領取後戶口價值。</p>' : ''}</section>
`,!passiveMode,state.pageId)}
  ${details}<div class="actions"><button class="ava-button ava-button--primary" data-action="next" type="button">繼續 →</button></div>`;
}

function independentComparison(state, official) {
  const session=state.session, passive=(session.comparisonStrategy || 'none')!=='none';
  const selections=independentSelections(session,official,passive);
  const fair=compareIndependent({session,official,selections});
  const goal=normalizeMoneyValue(session.targetCapital), monthly=normalizeMoneyValue(session.targetMonthly);
  const points=phaseStrategyChoices(official).filter(p=>p.strategy_code!=='none');
  const parts=activeSavingPhases(session).map(p=>{
    const choice=selections[p.id], offset=p.offset;
    const years=choice.years || [];
    return `<section class="part-comparison"><h2>${['第一份','第二份','第三份'][p.id-1]}</h2>${passive ? `<span>開始領取年齡</span><div class="strategy-grid part-strategies">${points.map(point=>`<button type="button" class="strategy-card ${choice.code===point.strategy_code?'is-selected':''}" aria-pressed="${choice.code===point.strategy_code}" data-action="part-strategy" data-part="${p.id}" data-value="${esc(point.strategy_code)}">${ageAtPolicyYear(state,offset+point.policyYear) == null ? '第 '+point.policyYear+' 年' : ageAtPolicyYear(state,offset+point.policyYear)+' 歲'}</button>`).join('')}</div>` : ''}<div class="timeline-rail part-years" id="part-years-${p.id}" data-scroll-context="part-${p.id}-${choice.code}">${years.map(year=>`<button type="button" class="timeline-rail__item ${choice.year===year?'is-selected':''}" data-action="part-year" data-part="${p.id}" aria-selected="${choice.year===year}" data-value="${year}" aria-pressed="${choice.year===year}"><strong>${ageAtPolicyYear(state,offset+year)==null ? '第 '+year+' 年' : ageAtPolicyYear(state,offset+year)+' 歲'}</strong><small>第 ${year} 年</small></button>`).join('')}</div>${passive && fair.parts ? `<p>每月收入等值 <strong>${money(fair.parts.find(x=>x.id===p.id)?.income/12)}</strong></p>` : ''}</section>`;
  }).join('');
  const scale=Math.max(goal??0,fair.bank??0,fair.saving??0,1);
  const incomeScale=Math.max(monthly??0,(fair.annualUsable??0)/12,1);
  const horizon=Math.max(0,...activeSavingPhases(session).map(p=>(selections[p.id]?.year||0)+p.offset));
  const fixed=existingFixedValue(session,horizon);
  const plan=fair.parts?.every(p=>p.saving!=null) ? fair.parts.reduce((sum,p)=>sum+p.saving,0) : null;
  const incomePanel=`<strong>期望 ${money(monthly)}</strong>${comparisonGoalBar({title:'各份 Saving Plan · 每月收入等值',value:fair.annualUsable==null?null:fair.annualUsable/12,goal:monthly,kind:'saving',official,maxValue:incomeScale})}${(fair.parts||[]).map(p=>`<p>${['第一份','第二份','第三份'][p.id-1]} · 累積領取 ${p.withdrawalYears} 年，共 ${money(p.cumulative)}</p>`).join('')}`;
  const details=savingReturnDetails(state,official,(fair.parts || []).map(p=>({
    id:p.id,year:p.year,offset:p.offset,annual:p.annualContribution,code:p.code,
    value:fair.available ? p.saving : null,income:fair.available && p.valid ? p.income : null,
    cumulative:fair.available && p.valid ? p.cumulative : null
  })),passive);
  const goalPanel=`<section class="gap-comparison"><strong>期望 ${money(goal)}</strong><div class="outcome-grid v150-target-bars">${accountGoalBar({title:'只放銀行',value:fair.bank,goal,kind:'bank',official,maxValue:scale,fixed})}${accountGoalBar({title:'銀行＋Saving Plan',value:fair.saving,goal,kind:'saving',official,maxValue:scale,fixed,plan})}</div>${arrangementDifference(fair.bank,fair.saving)}${passive ? receivedTotalComparison(fair.bank,fair.saving,fair.cumulativeUsed) : ''}${fair.reason ? `<p>${esc(fair.reason)}</p>` : ''}${fair.available && fair.saving==null ? '<p>部分所選年份未有官方戶口價值，暫未能合計。</p>' : ''}<p class="calculation-note">按各份所選年齡合計，共用銀行資金只計一次。不同年齡的數值未作折現。${(session.selectedTools||[]).includes('fixed_deposit') ? ' 兩邊均計入現有定期，到期後以零息保留。' : ''}</p></section>`;
  return `${parts}${passive ? comparisonDisclosure('income','被動收入',incomePanel,true,state.pageId) : ''}
  ${comparisonDisclosure('goal','你期望要到達的目標',goalPanel,!passive,state.pageId)}
  ${details}<div class="actions"><button class="ava-button ava-button--primary" data-action="customer-view" type="button">一鍵客戶頁 →</button></div>`;
}

// Closing uses the customer's stated goals and planned premiums only. The
// current official multiplier does not identify guaranteed benefits separately.
function closingPage(state, official, overrides = {}) {
  const s=state.session, labels=lifestyleLabels(official,overrides), images=lifestyleImages(official);
  const label=(id,fallback)=>journeyRecord(official,id)?.subject || fallback;
  const question=journeyRecord(official,'closing-question')?.content || '既然而家嘅安排可以幫你更接近目標，由今日開始逐步部署，你認為呢？';
  const selected=LIFESTYLES.filter(([key])=>(s.lifestyles || []).includes(key));
  const phases=activeSavingPhases(s);
  const amounts=phases.map(p=>normalizeMoneyValue(p.annualContribution));
  const total=amounts.length && amounts.every(a=>a!=null) ? amounts.reduce((sum,a)=>sum+a*5,0) : null;
  const goal=normalizeMoneyValue(s.targetCapital), monthly=normalizeMoneyValue(s.targetMonthly);
  const photos=selected.map(([key,label])=>`<figure><img src="${esc(images[key])}" alt=""><figcaption>${esc(labels[key] || label)}</figcaption></figure>`).join('');
  return `<section class="saving-closing" aria-label="方案部署總結">
    ${photos ? `<div class="summary-lifestyles closing-lifestyles">${photos}</div>` : ''}
    <div class="closing-goal"><h2>${esc(label('closing-goal','你嘅理想目標'))}</h2><p>${s.targetAge == null || s.targetAge === '' ? '' : esc(s.targetAge)+' 歲 · '}${goal == null ? '未設定總金額' : '期望總金額 '+money(goal)}${monthly == null ? '' : ` · 期望每月收入 ${money(monthly)}`}</p></div>
    ${normalizeMoneyValue(s.existingCapital) == null && normalizeMoneyValue(s.existingMonthly) == null ? '' : `<div class="closing-current"><h2>${esc(label('closing-current','現有安排'))}</h2><p>${normalizeMoneyValue(s.existingCapital) == null ? '' : '預計總金額 '+money(s.existingCapital)}${normalizeMoneyValue(s.existingMonthly) == null ? '' : ' · 預計每月收入 '+money(s.existingMonthly)}</p></div>`}
    <div class="closing-plan"><h2>${esc(label('closing-plan','新增 Saving Plan'))}</h2>
      ${phases.map((p,i)=>`<p>${['第一份','第二份','第三份'][p.id-1]} · 每年 ${money(amounts[i])}，供款 5 年</p>`).join('')}
      ${total == null ? '' : `<strong>合計供款 ${money(total)}</strong>`}
    </div>
    <p class="closing-question">${esc(question)}</p>
  </section><div class="actions"><button class="ava-button ava-button--primary" data-action="customer-view" type="button">${esc(label('closing-action','查看方案'))} →</button></div>`;
}

export function phaseComparison(state, official) { return unifiedComparison(state, official).replace('<button class="ava-button ava-button--primary" data-action="next" type="button">繼續 →</button>', '<button class="ava-button ava-button--primary" data-action="customer-view" type="button">查看客戶頁 →</button>'); }

function p7(state, official) {
  if (state.session.scenario === 'unified') {
    const first = activeSavingPhases(state.session).slice(0, 1);
    return `<div class="phase-journey phase-journey--intro">${savingPhaseCards(first, state)}</div><div class="actions"><button class="ava-button ava-button--primary" data-action="next" type="button">查看目標比較 →</button></div>`;
  }
  if (state.session.scenario !== 'scenario1') return p7Legacy(state, official);
  const points = phaseStrategyChoices(official);
  const { phases, result } = withdrawalPortfolio(state.session, official);
  const sections = phases.map(phase => {
    const id = phase.id === 1 ? 'withdrawal-start-rail' : `withdrawal-start-rail-${phase.id}`;
    const timeline = ageYearRail({ id, items: points.map(item => ({ year: item.strategy_code === 'none' ? null : phase.offset + item.policyYear, localYear: item.policyYear, value: item.strategy_code === 'none' ? 'none' : item.policyYear, strategyCode: item.strategy_code, phaseId: phase.id })), selected: phase.offset + phase.startYear, state, action: 'select-withdrawal-start', selectedStrategy: phase.strategyCode });
    const exploreId = phase.id === 1 ? 'withdrawal-explore-rail' : `withdrawal-explore-rail-${phase.id}`;
    const postTimeline = ageYearRail({ id: exploreId, items: phase.years.map(year => ({ year: phase.offset + year, localYear: year, value: year, phaseId: phase.id })), selected: phase.overallPolicyYear, state, action: 'select-withdrawal-year', context: phase.strategyCode });
    return `<section class="withdrawal-phase" data-withdrawal-phase="${phase.id}"><h2>${phase.label} — 幾時開始使用？</h2><div class="time-bar-card timeline-rail-card">${timeline}</div><h3>開始之後，時間行落去會點？</h3><div class="time-bar-card timeline-rail-card">${postTimeline}</div>${withdrawalMetrics(phase.result, false)}${phase.result.available ? '' : `<p class="ava-status ava-status--warning" role="status">${esc(phase.result.message)}</p>`}</section>`;
  }).join('');
  return `${sections}${phases.length > 1 ? `<section class='withdrawal-summary'><h2>整體效果</h2><p class='calculation-note'>按以上各期目前選擇合計</p>${combinedWithdrawalMetrics(result)}${result.available ? '' : `<p class='ava-status ava-status--warning' role='status'>${esc(result.message)}</p>`}</section>` : ''}<p class='calculation-note p7-summary-note'>以上各期結果已按目前使用設定整理；詳細數值見各期及整體效果。</p><div class='actions p7-summary-actions'><button class='ava-button ava-button--primary' data-action='customer-view' type='button'>一 click 睇客戶頁 →</button></div>`;
}

function p7Legacy(state, official) {
  const points = phaseStrategyChoices(official);
  const { phases, result } = withdrawalPortfolio(state.session, official);
  const sections = phases.map(phase => {
    const id = phase.id === 1 ? 'withdrawal-start-rail' : `withdrawal-start-rail-${phase.id}`;
    const timeline = ageYearRail({ id, items: points.map(item => ({ year: item.strategy_code === 'none' ? null : phase.offset + item.policyYear, localYear: item.policyYear, value: item.strategy_code === 'none' ? 'none' : item.policyYear, strategyCode: item.strategy_code, phaseId: phase.id })), selected: phase.offset + phase.startYear, state, action: 'select-withdrawal-start', selectedStrategy: phase.strategyCode });
    const exploreId = phase.id === 1 ? 'withdrawal-explore-rail' : `withdrawal-explore-rail-${phase.id}`;
    const postTimeline = ageYearRail({ id: exploreId, items: phase.years.map(year => ({ year: phase.offset + year, localYear: year, value: year, phaseId: phase.id })), selected: phase.overallPolicyYear, state, action: 'select-withdrawal-year', context: phase.strategyCode });
    return `<section class="withdrawal-phase" data-withdrawal-phase="${phase.id}"><h2>${phase.label} — 幾時開始使用？</h2><div class="time-bar-card timeline-rail-card">${timeline}</div><h3>開始之後，時間行落去會點？</h3><div class="time-bar-card timeline-rail-card">${postTimeline}</div>${withdrawalMetrics(phase.result, false)}${phase.result.available ? '' : `<p class="ava-status ava-status--warning" role="status">${esc(phase.result.message)}</p>`}</section>`;
  }).join('');
  return `${sections}${phases.length > 1 ? `<section class="withdrawal-summary"><h2>整體效果</h2><p class="calculation-note">按以上各期目前選擇合計</p>${combinedWithdrawalMetrics(result)}${result.available ? '' : `<p class="ava-status ava-status--warning" role="status">${esc(result.message)}</p>`}</section>` : ''}<div class="actions"><button class="ava-button ava-button--primary" data-action="customer-view" type="button">一 click 睇客戶頁 →</button></div>`;
}

function withdrawalMetrics(result, combined = true) {
  const labels = combined ? ['合計每年可使用', '合計累積已使用', '合計戶口價值'] : ['每年可使用', '累積已使用', '當時戶口價值'];
  return `<div class="withdrawal-result">${['annualUsable', 'cumulativeUsed', 'remainingValue'].map((key, index) => `<div><span>${labels[index]}</span><strong data-${combined ? 'portfolio' : 'phase'}-metric="${key}">${result.available ? money(result[key]) : '—'}</strong></div>`).join('')}</div>`;
}

function combinedWithdrawalMetrics(result) { return withdrawalMetrics(result); }

// Use the same selected year, budget and withdrawal scenario in shared images.
export function savingComparisonPosterOutcome(state, official = {}) {
  const session = state.session, year = session.policyYear;
  return independentPoster(state, official);
}

function independentPoster(state, official) {
  const session=state.session, phases=activeSavingPhases(session);
  const label=(id,fallback)=>journeyRecord(official,id)?.subject || fallback;
  const timelineLabel=esc(label('summary-timeline','同步觀察時間點'));
  const codes=customerSummaryCodes(session,official);
  const years=customerSummaryTimeline(session,official,codes);
  const selected=customerSummarySelectedYear(session,years);
  const snapshots=years.map(year=>({year, result:customerSummarySnapshot(session,official,year,codes)}));
  const goal=normalizeMoneyValue(session.targetCapital);
  const age=year=>ageAtPolicyYear(state,year)==null ? '第 '+year+' 年' : ageAtPolicyYear(state,year)+' 歲';
  const title=id=>['第一份','第二份','第三份'][id-1] || '';
  const context=(session.selectedTools||[]).map(key=>({cash:'銀行存款',fixed_deposit:'定期存款',market:'股票／ETF',saving_plan:'儲蓄計劃'})[key]||key).join(' ＋ ');
  const timeline=years.length ? `<div class="summary-timeline" role="group" aria-label="${timelineLabel}"><span>${timelineLabel}</span><div>${years.map(y=>`<button type="button" data-action="summary-year" data-value="${y}" aria-pressed="${y===selected}" class="${y===selected?'is-selected':''}">${age(y)}<small>第 ${y} 年</small></button>`).join('')}</div></div>` : '<p>未有足夠共同官方年份可比較。</p>';
  const hasPassive=Object.values(codes).some(c=>c!=='none');
  const totalFor=r=>r.saving==null || (hasPassive && r.cumulativeUsed==null) ? null : r.saving+(hasPassive?r.cumulativeUsed:0);
  const difference=(bank,total)=>bank==null || total==null ? '未有完整資料' : (total>bank?'+':total<bank?'−':'')+money(Math.abs(total-bank));
  const bankCard=`<article class="outcome-card summary-bank-card"><h3>銀行／${savingPlanText('銀行＋Saving Plan')} <small>期望 ${money(goal)}</small></h3>
    <div class="summary-bank-table" style="--points:${Math.max(1,snapshots.length)}">
      <div class="summary-bank-row"><p class="summary-row-label">時間點</p>${snapshots.map(({year})=>`<p><b>${age(year)}</b><small>第 ${year} 年</small></p>`).join('')}</div>
      <div class="summary-bank-row"><p class="summary-row-label">只放銀行</p>${snapshots.map(({result:r})=>`<p>${money(r.bank ?? null)}</p>`).join('')}</div>
      <div class="summary-bank-row"><p class="summary-row-label">${savingPlanText('銀行＋Saving Plan')}</p>${snapshots.map(({result:r})=>`<p>${money(totalFor(r))}</p>`).join('')}</div>
      <div class="summary-bank-row summary-bank-difference"><p class="summary-row-label">兩個安排相差</p>${snapshots.map(({result:r})=>`<p><b>${difference(r.bank,totalFor(r))}</b></p>`).join('')}</div>
    </div>${hasPassive?'<p class="summary-note">方案總額包括戶口價值及累積已領取。</p>':''}
    ${snapshots.some(x=>x.result.reason || x.result.saving==null)?'<p>官方未提供部分保單年回報，該時間點暫未能合計方案價值。</p>':''}</article>`;
  const partCards=phases.map(p=>{
    const code=codes[p.id]||'none', passive=code!=='none';
    const strategies=phaseStrategyChoices(official).filter(x=>x.strategy_code!=='none');
    const controls=`<div class="summary-mode" role="group" aria-label="${title(p.id)}顯示安排">${[['auto',label('p09-auto','自動滾存')],['income',label('p09-passive','被動收入')]].map(([mode,label])=>`<button type="button" data-action="summary-mode" data-part="${p.id}" data-value="${mode}" aria-pressed="${mode==='income'?passive:!passive}">${esc(label)}</button>`).join('')}</div>
      ${passive ? `<div class="summary-strategies">${strategies.map(x=>`<button type="button" data-action="summary-strategy" data-part="${p.id}" data-value="${esc(x.strategy_code)}" aria-pressed="${x.strategy_code===code}">第 ${x.policyYear} 年開始領取</button>`).join('')}</div>` : ''}`;
    const points=snapshots.map(({year,result:r})=>{
      const part=r.parts?.find(x=>x.id===p.id);
      if(!part && year<=p.offset) return `<div class="summary-point ${year===selected?'is-selected':''}"><p><b>${age(year)} · 第 ${year} 年</b></p><p>尚未開始供款</p></div>`;
      return `<div class="summary-point ${year===selected?'is-selected':''}"><p><b>${age(year)} · 第 ${year-p.offset} 保單年</b></p><p>戶口價值 ${money(part?.saving ?? null)}</p>${passive ? `<p>每年可領取 ${money(part?.income ?? null)} · 每月等值 ${money(part?.income==null?null:part.income/12)}</p><p>累積已領取 ${money(part?.cumulative ?? null)}</p>` : ''}</div>`;
    }).join('');
    return `<article class="outcome-card summary-part-card summary-withdrawal-card"><div class="summary-part-heading"><h3>${title(p.id)}</h3>${controls}</div>${points}</article>`;
  }).join('');
  const selectedResult=snapshots.find(x=>x.year===selected)?.result;
  const incomeTotal=Object.values(codes).some(c=>c!=='none') && selectedResult?.annualUsable!=null
    ? `<article class="outcome-card summary-part-card"><h3>被動收入合計</h3><p>${age(selected)} · 第 ${selected} 年</p><p>每年可領取 ${money(selectedResult.annualUsable)}</p><p>每月等值 ${money(selectedResult.annualUsable/12)}</p></article>` : '';
  const contributions=phases.map(p=>{
    const start=ageAtPolicyYear(state,p.offset),end=ageAtPolicyYear(state,p.offset+5);
    return `<article class="outcome-card summary-contribution-card"><h3>${title(p.id)} · ${esc(label('summary-contribution','供款安排'))}</h3><p>${start==null||end==null?'第 '+(p.offset+1)+' 至 '+(p.offset+5)+' 年':start+' 歲至 '+end+' 歲'} · 供款 5 年</p><p>每年 ${money(p.annualContribution)}</p><p>供款總額 ${money(p.annualContribution==null?null:p.annualContribution*5)}</p></article>`;
  }).join('');
  return `${timeline}<div class="summary-comparison-grid">
    <article class="outcome-card"><h3>客人現有安排</h3><p>${esc(context || '未選擇')}</p></article>
    ${bankCard}${contributions}${partCards}${incomeTotal}</div>
    <p class="summary-note">銀行與方案按同一觀察年比較。方案總額包括戶口價值及累積已領取金額。實際結果可能因保單條款及所選假設而不同。</p>`;
}

function customerView(state, official, meta, overrides = {}) {
  const { phases, result } = withdrawalPortfolio(state.session, official);
  const method = official.current_methods?.find(x => x.method_key === state.session.currentMethod)?.display_name || '現有安排';
  const scenario = state.session.scenario;
  const context = scenario === 'unified' ? (state.session.selectedTools || []).map(key => ({cash:'銀行存款',fixed_deposit:'定期存款',market:'股票／ETF',saving_plan:'儲蓄計劃'})[key] || '').map(esc).join(' ＋ ') : scenario === 'scenario2' ? (state.session.investmentTools || []).map(toolLabel).map(esc).join(' ＋ ') : scenario === 'scenario3' ? (state.session.scenarioGoals || []).map(key => SCENARIO_GOALS.find(item => item[0] === key)?.[1]).map(esc).join(' ＋ ') : esc(method);
  const contextLabel = scenario === 'scenario3' ? '你重視的特點' : '你而家嘅做法';
  const contextNote = scenario === 'scenario3' ? '只記錄你揀選的方向，不作產品評分。' : '保留現有選擇，不作未有資料的推算。';
  const lead = scenario === 'unified' ? '現有安排可以繼續，同時探索另一筆預先規劃的儲蓄。' : scenario === 'scenario3' ? '未必需要一件工具負責晒所有角色；複利儲蓄安排可以係另一筆預先規劃的未來資源。' : scenario === 'scenario2' ? '現有工具可以繼續，同時看看另一筆複利儲蓄安排的官方已知價值。' : `原有 ${esc(method)} 可以繼續，同時多一筆可以預先規劃嘅未來資源。`;
  const generatedAt = new Date().toLocaleDateString('zh-HK', { year: 'numeric', month: 'long', day: 'numeric' });
  const contributions = phases.map(phase => { const amount = Number(phase.annualContribution); const total = Number.isFinite(amount) && amount > 0 ? amount * 5 : null; return `<div class="customer-phase-row" data-contribution-phase="${phase.id}"><b>${scenario === 'unified' ? ['第一份','第二份','第三份'][phase.id-1] : phase.label}</b><small>每年 ${money(amount)} · 供款 5 年<br>供款總額 ${money(total)}</small></div>`; }).join('');
  const arrangement = phases.map(phase => {
    const choice = phase.autoAccumulation ? '自動滾存' : phase.startYear == null ? '暫未有可用安排' : `第 ${phase.startYear} 年開始`;
    const age = ageAtPolicyYear(state, phase.overallPolicyYear);
    const metrics = phase.result.available ? `${phase.autoAccumulation ? '沒有提取' : `每年 ${money(phase.result.annualUsable)}`} · 累積已使用 ${money(phase.result.cumulativeUsed)}<br>戶口 ${money(phase.result.remainingValue)}` : '暫未有可顯示結果';
    return `<div class="customer-phase-row" data-customer-withdrawal-phase="${phase.id}"><b>${phase.label}：${choice}</b><small>探索第 ${phase.selectedYear ?? '—'} 年（${age == null ? '—' : `${age}歲`}）<br>${metrics}</small></div>`;
  }).join('');
  const summary = phases.length > 1 ? `<h2>整體效果</h2><p class="calculation-note">按以上各期目前選擇合計</p>${combinedWithdrawalMetrics(result)}` : '';

  const lifestyleSummary = orderedJourney(LIFESTYLES, official, 'card').filter(([key]) => (state.session.lifestyles || []).includes(key)).map(([key,label]) => `<figure><img src="${esc(lifestyleImages(official)[key])}" alt=""><figcaption>${esc(lifestyleLabels(official, overrides)[key] ?? label)}</figcaption></figure>`).join('');
  const goals = selectedPurposes(state.session).map(key => ({flexibility:'靈活性',growth_income:'財富增長／收息',future:'為未來預備',stability:'穩定'})[key] || key).map(esc).join('、');
  const personal = `<section class="customer-personal"><h2>你期望嘅生活</h2><div class="summary-lifestyles">${lifestyleSummary}</div><p>目標年齡：${esc(state.session.targetAge ?? '未填寫')} · 期望每月收入：${normalizeMoneyValue(state.session.targetMonthly) == null ? '未有預算' : money(state.session.targetMonthly)} · 期望總金額：${normalizeMoneyValue(state.session.targetCapital) == null ? '未有預算' : money(state.session.targetCapital)}</p>${goals ? `<p>理想理財效果：${goals}</p>` : ''}</section>`;
  if (scenario === 'unified') {
    return `<div class="customer-view" data-ava-mode="presentation"><div class="presentation-label">AVA Saving · 客戶總結</div><h1>你期望要到達的目標</h1>${personal}<div class="customer-grid summary-cards">${independentPoster(state,official)}</div><div class="actions presentation-actions customer-summary-actions"><button class="ava-button ava-button--primary" data-action="poster-save" type="button">儲存 PNG 圖片</button><button class="ava-button ava-button--secondary" data-action="poster-share" type="button">分享圖片</button><button class="ava-button ava-button--secondary" data-action="close-customer" type="button">返回對話</button></div></div>`;
  }
  return `<div class="customer-view" data-ava-mode="presentation">${personal}<div class="presentation-label">Customer Presentation · ${meta.stale ? '離線快取資料' : 'AVA Saving'}</div><h1>${scenario === 'scenario3' ? '你重視的方向' : '現有方法'} ＋ 新增安排<br><span>＝ 新嘅整體資源畫面</span></h1><p class="presentation-lead">${lead}</p><div class="customer-grid"><div class="customer-block"><span>${contextLabel}</span><strong>${context}</strong><small>${contextNote}</small></div><div class="customer-block customer-block--accent"><span>複利儲蓄安排 · ${phases.length} 期</span><strong>${result.available ? money(result.remainingValue) : '—'}</strong><small>${result.available ? `${phases.length}期合計戶口價值 · 按各期目前使用設定` : esc(result.message)}</small></div><div class="customer-block customer-block--phases"><span>各期供款安排</span>${contributions}${phases.length > 1 ? `<div class="customer-contribution-total"><span>合計供款</span><strong>${money(result.totalContribution)}</strong></div>` : ''}</div><div class="customer-block customer-block--phases"><span>各期使用安排</span>${arrangement}</div></div>${summary}<p class="disclosure">以上複利儲蓄安排數字按各期現有官方資料計算；客戶輸入的現有方法及任何假設會清楚分開展示。資料版本：${esc(official.version?.data_version || '未提供')}；生成日期：${generatedAt}。</p><div class="actions presentation-actions customer-summary-actions" data-summary-actions="right"><button class="ava-button ava-button--primary" data-action="poster-save" type="button">儲存 PNG 圖片</button><button class="ava-button ava-button--secondary" data-action="poster-share" type="button">分享圖片</button><button class="ava-button ava-button--secondary" data-action="close-customer" type="button">返回對話</button></div></div>`;
}

function unavailable(message) { return `<div class="ava-status ava-status--warning">${esc(message)}</div>`; }
function renderEditPanel(app, state, page, title, subtitle, official) {
  const current = state.pageId;
  const cards = [...app.querySelectorAll(`[data-action="select-method"], [data-action="select-purpose"], [data-action="select-scenario"], [data-action="toggle-investment-tool"], [data-action="toggle-mindset"], [data-action="toggle-unified-tool"], [data-action="select-unified-purpose"], [data-action="toggle-concern"], [data-action="toggle-lifestyle"], [data-guided-card]`)].map((button, index) => ({ id: button.dataset.cardId, headline: button.querySelector('strong')?.textContent || '', subtext: button.querySelector('small, p')?.textContent || '', index }));
  if (current === 'MINDSET') LIFESTYLES.forEach(([key]) => { const id = `v142-p02-${key}`; cards.push({id, headline:app.querySelector(`[data-journey-content="${id}"]`)?.textContent ?? journeyText(official, {}, current, id, LIFESTYLE_PROMPTS[key]), subtext:'', index:cards.length}); });
  if (current === 'GAP') app.querySelectorAll('[data-gap-content]').forEach(node => cards.push({id:node.dataset.gapContent, headline:node.textContent || '', subtext:'', index:cards.length}));
  if (['P2','P3','CONCERNS','GAP'].includes(current)) app.querySelectorAll('[data-journey-content]').forEach(node => cards.push({id:node.dataset.journeyContent, headline:node.textContent || '', subtext:'', index:cards.length}));
  if (current === 'CONCERNS') cards.push({id:'v141-question-guide', headline:app.querySelector('[data-concerns-guide]')?.textContent || '', subtext:'', index:cards.length});
  const isLocal = current.startsWith('LOCAL_');
  const localPage = isLocal ? page : {};
  const type = localPage.page_type || 'content';
  const media = normalizeMediaList(localPage.media, type);
  const mediaFields = isLocal && type !== 'content' ? `<div class="media-editor"><p class="quiet-note">雲端媒體只保存 reference / metadata；本機不會保存圖片或影片檔案。</p>${media.map((item, index) => `<label class="ava-label" for="media-ref-${index}">${type === 'image' ? `圖片 ${index + 1}` : '影片'} reference<input class="ava-input" id="media-ref-${index}" data-media-index="${index}" data-media-part="cloudFileRef" value="${esc(item.cloudFileRef)}"><input class="ava-input" data-media-index="${index}" data-media-part="providerType" placeholder="provider type（平台連接後使用）" value="${esc(item.providerType)}"><input class="ava-input" data-media-index="${index}" data-media-part="altText" placeholder="替代文字" value="${esc(item.altText)}"></label>`).join('')}${media.length < (type === 'image' ? 6 : 1) ? `<button class="ava-button ava-button--secondary" data-action="add-media-reference" type="button">新增${type === 'image' ? '圖片' : '影片'} reference</button>` : ''}</div>` : '';
  app.insertAdjacentHTML('beforeend', `<section class="edit-panel ava-card" data-edit-page="${esc(current)}" aria-label="前台編輯"><h2>前台編輯</h2><p class="quiet-note">只保存本機呈現設定；官方內容、回報表及 multiplier 不可編輯。</p>${isLocal ? `<label class="ava-label" for="edit-page-type">頁面類型<select class="ava-input" id="edit-page-type"><option value="content" ${type === 'content' ? 'selected' : ''}>內容</option><option value="image" ${type === 'image' ? 'selected' : ''}>Image 媒體頁</option><option value="video" ${type === 'video' ? 'selected' : ''}>Video 媒體頁</option></select></label>` : ''}<label class="ava-label" for="edit-title">標題</label><input class="ava-input" id="edit-title" value="${esc(title)}"><label class="ava-label" for="edit-subtitle">副標題</label><textarea class="ava-input" id="edit-subtitle">${esc(subtitle)}</textarea>${isLocal ? `<label class="ava-label" for="edit-content">Supporting text / content</label><textarea class="ava-input" id="edit-content">${esc(localPage.content || '')}</textarea>${mediaFields}` : ''}<label class="field-inline" for="edit-visible"><span>顯示此頁</span><input id="edit-visible" type="checkbox" ${page.enabled !== false ? 'checked' : ''}></label>${cards.length ? `<details><summary>編輯對話卡文字</summary>${cards.map(card => `<label class="ava-label" for="edit-card-${card.index}">卡片 ${card.index + 1}<input class="ava-input" id="edit-card-${card.index}" data-edit-card="${esc(card.id)}" data-edit-part="headline" value="${esc(card.headline)}"><textarea class="ava-input" data-edit-card="${esc(card.id)}" data-edit-part="subtext">${esc(card.subtext)}</textarea></label>`).join('')}</details>` : ''}<div class="actions"><button class="ava-button ava-button--secondary" data-action="preview" type="button">預覽前台</button><button class="ava-button ava-button--primary" data-action="save-override" type="button">儲存本機設定</button><button class="ava-button ava-button--secondary" data-action="move-page" data-direction="-1" type="button">頁面上移</button><button class="ava-button ava-button--secondary" data-action="move-page" data-direction="1" type="button">頁面下移</button><button class="ava-button ava-button--subtle" data-action="add-page" type="button">新增本機內容頁</button><span class="media-add-choice">新增 Media Page：<button class="ava-button ava-button--subtle" data-action="add-media-page" data-media-type="image" type="button">Image</button><button class="ava-button ava-button--subtle" data-action="add-media-page" data-media-type="video" type="button">Video</button></span>${isLocal ? '<button class="ava-button ava-button--subtle" data-action="delete-page" type="button">刪除本機頁</button>' : ''}<button class="ava-button ava-button--subtle" data-action="backup" type="button">備份設定</button><label class="ava-button ava-button--subtle file-button" for="restore-backup">還原設定</label><input id="restore-backup" type="file" accept="application/json" data-action="restore-file"><button class="ava-button ava-button--subtle" data-action="restore-defaults" type="button">還原官方設定</button></div></section>`);
}

function renderPreviewPanel(app) {
  app.insertAdjacentHTML('beforeend', '<section class="edit-panel ava-card preview-panel" aria-label="前台預覽"><h2>前台預覽</h2><p class="quiet-note">以下就是客戶會看到的複利儲蓄安排前台；目前修改尚未儲存。</p><div class="actions"><button class="ava-button ava-button--secondary" data-action="return-edit" type="button">返回編輯</button><button class="ava-button ava-button--primary" data-action="save-preview" type="button">儲存本機設定</button></div></section>');
}

function legacyP5(state, official) {
  const phases = activeSavingPhases(state.session);
  const currentAge = getCustomerAge(state);
  const completionAge = ageAtPolicyYear(state, phases.length * 5);
  const cards = phases.map(phase => {
    const amount = Number(phase.annualContribution);
    const total = Number.isFinite(amount) && amount > 0 ? amount * 5 : null;
    const years = Array.from({ length: 5 }, (_, index) => phase.offset + index + 1);
    const amountControl = `<div class='money-input phase-amount-input'><span>HK$</span><input data-phase-annual='${phase.id}' data-money-input inputmode='numeric' type='text' value='${inputMoney(amount)}' placeholder='例如 80000' aria-label='${phase.label}每年安排'></div>`;
    return `<section class='ava-card saving-phase' data-saving-phase='${phase.id}'><div class='phase-heading'><h2>${phase.label} 複利儲蓄安排</h2>${phase.id > 1 ? `<button class='ava-button ava-button--subtle' data-action='remove-saving-phase' data-phase-id='${phase.id}' type='button'>${phase.id === 2 && phases.length === 3 ? '收起第二、三期' : `收起${phase.label}`}</button>` : ''}</div><div class='phase-flow'><div class='phase-step'><span class='phase-step-number'>1</span><div><span>每年安排</span>${amountControl}</div></div><div class='phase-flow-arrow' aria-hidden='true'>↓</div><div class='phase-step'><span class='phase-step-number'>2</span><div><span>${years.map(year => `第${year}年`).join(' → ')}</span><small>連續 5 年的安排時間</small></div></div><div class='phase-flow-arrow' aria-hidden='true'>↓</div><div class='phase-step'><span class='phase-step-number'>3</span><div><span>5年總投入</span><strong data-phase-total='${phase.id}'>${money(total)}</strong></div></div></div></section>`;
  }).join('<div class="phase-arrow" aria-hidden="true">↓</div>');
  const comparison = state.session.scenario === 'unified' ? `<div data-v150-comparison>${phaseComparison(state, official)}</div>` : '';
  return `<div class='phase-journey'>${cards}</div>${phases.length < 3 ? `<div class='actions phase-add'><button class='ava-button ava-button--secondary' data-action='add-saving-phase' type='button'>${phases.length === 1 ? '＋ 繼續下一個 5 年' : '＋ 再加入下一個 5 年'}</button></div>` : ''}<p class='calculation-note'>每一期都係一份獨立的 5 年複利儲蓄安排。<br>目前歲數 ${currentAge == null ? '—' : `${currentAge}歲`} · 完成供款時歲數 ${completionAge == null ? '—' : `${completionAge}歲`}</p>${state.session.scenario === 'unified' ? comparison : `<div class='actions'><button class='ava-button ava-button--primary' data-action='next' type='button'>探索時間 →</button></div>`}`;
}
