import { independentSelections, customerSummaryCodes, customerSummaryTimeline, customerSummaryPickerYears } from './v150-comparison.js';
import { ENDPOINT, applyLocalOverrides, loadCachedOfficial, loadOfficialData, loadOverrides, saveOverrides } from './data.js';
import { activateSavingPhase, applySessionInput, createState, effectiveAnnualContribution, getCustomerAge, goBack, goTo, handleP3InputEvent, normalizeMoneyState, removeSavingPhase, resolveTargetYear, selectPhaseWithdrawal, selectPhaseWithdrawalYear, selectedPurposes, toggleUnifiedPurpose, updateP3LiveDom, targetAgeInvalid } from './state.js';
import { exportCustomerView, exportPosterPng } from './pdf.js';
import { gapResult, lifestyleImages, lifestyleLabels, marketSimulatorResult, phaseComparison, savingComparisonPosterOutcome, targetAgeOutcome, render } from './views.js';
import { MEDIA_TYPES, MEDIA_LIMITS, normalizeMedia } from './media.js';
import { downloadPortableBackup, validatePortableBackup } from './portable.js';
import { ENTRY_MODES, avaReturnHref, getEntryMode } from './integration.js';
import { exchangeAdminLaunch, handleAdminTabKeydown, openJourneyRecord, updateJourneyNavigator, publishOfficial, readChangedAdminPayload, renderAdmin, resetAdminTab, switchAdminRecord, switchAdminTab } from './admin.js';
import { APP_VERSION, BUILD_ID } from './build.js';
import { currentPath, supportedYears, phaseStrategyChoices } from './calculation.js';
import { formatMoneyInputElement, normalizeMoneyValue, parseMoney, readInputValue } from './money.js';
import { MINDSETS, INVESTMENT_TOOLS, SCENARIO_GOALS, investmentPath, scenarioRoute, toggleChoice } from './scenario-flow.js';
import { SCENARIO2_MARKET_HISTORY, normalizedMarketSeries, simulateMarketHistory, installMarketRows, restoreMarketRows } from './scenario2-market-history.js';
import { fetchDeploymentMetadata, reloadOnceForBuild, requestSkipWaiting, shouldForceUpdate, updateStatusMarkup } from './update-gate.js';

const app = document.querySelector('#app');
const versionNode = document.querySelector('#app-version');
if (versionNode) versionNode.textContent = APP_VERSION;
const formatMoney = value => { const parsed = normalizeMoneyValue(value); return parsed == null ? '—' : `HK$ ${Math.round(parsed).toLocaleString('en-US')}`; };
window.__AVA_SAVING_BUILD__ = BUILD_ID;
console.info('[5PAY Saving] build %s', BUILD_ID);
const state = createState();
const entryMode = getEntryMode(location.search);
const shouldRegisterServiceWorker = [
  ENTRY_MODES.standalone,
  ENTRY_MODES.frontend,
  ENTRY_MODES.user,
  ENTRY_MODES.admin
].includes(entryMode);
let official = null; let meta = { source: 'loading' }; let overrides = loadOverrides(); let previewOverrides = null;
let adminAuthorization = null;
let serviceWorkerRegistration = null;
let appStarted = false;
let mandatoryUpdateInProgress = false;
const avaReturnLink = document.querySelector('#return-ava');
if (avaReturnLink) {
  let parentHref = '';
  try { if (window.parent !== window) parentHref = window.parent.location.href; } catch { /* cross-context access is unavailable */ }
  const contextHref = entryMode === ENTRY_MODES.standalone ? '../avaplatform/index.html' : avaReturnHref(entryMode, { parentHref, referrer: document.referrer });
  avaReturnLink.href = contextHref || './';
  if (!contextHref) avaReturnLink.title = '未提供 AVA 返回內容；返回 Saving 首頁';
}
const headerExpand = document.querySelector('#header-expand');
headerExpand?.addEventListener('click', () => {
  const header = document.getElementById('app-header');
  const expanded = headerExpand.getAttribute('aria-expanded') !== 'true';
  header.hidden = !expanded;
  headerExpand.setAttribute('aria-expanded', String(expanded));
  headerExpand.setAttribute('aria-label', expanded ? '收起頂欄' : '展開頂欄');
  headerExpand.textContent = expanded ? '⌃' : '⌄';
});
const editToggle = document.querySelector('#edit-toggle');
if (entryMode === ENTRY_MODES.frontend) {
  if (editToggle) editToggle.hidden = true;
  document.querySelector('#customer-view-button')?.setAttribute('hidden', '');
  document.querySelector('#reset-session')?.setAttribute('hidden', '');
}
if (entryMode === ENTRY_MODES.user) state.mode = 'edit';
if (entryMode !== ENTRY_MODES.standalone) document.querySelector('link[rel="manifest"]')?.remove();

function draw(focus = null, resetRails = []) {
  normalizeMoneyState(state.session);
  if (state.mode === 'use' && state.pageId === 'LIFESTYLE' && overrides.pages?.LIFESTYLE?.hidden) state.pageId = overrides.pages?.MINDSET?.hidden ? 'P1' : 'MINDSET';
  if (entryMode === ENTRY_MODES.unsupported) {
    app.innerHTML = '<div class="ava-status ava-status--warning" role="alert"><strong>此 AVA 入口未啟用。</strong><p>Saving 目前只支援 Frontstage 和 User/Edit 入口。</p></div>';
    return;
  }
  // Start with the automatic accumulation view until the customer chooses income.
  if (state.session.scenario === 'unified' && ['P6','P12'].includes(state.pageId) && state.session.comparisonStrategy == null) {
    state.session.comparisonStrategy = 'none';
  }
  const base = official || { flow: [], page_content: [], strategies: [], current_methods: [], return_tables: {}, version: {} };
  const effectiveOverrides = previewOverrides || overrides;
  // Snapshot only the currently rendered controls; never carry positions between pages.
  const railPositions = new Map([...app.querySelectorAll('.timeline-rail[id]')].map(rail => [rail.id, {
    context: rail.dataset.scrollContext, left: rail.scrollLeft
  }]));
  const samePage = app.dataset?.renderedPage === state.pageId && app.dataset?.customerView === String(state.customerView);
  if (samePage && state.session.scenario === 'unified') app.querySelectorAll('details[data-optional]').forEach(item => { state.session.optionalOpen[item.dataset.optional] = item.open; });
  const sameComparison = samePage && app.dataset?.comparisonMode === (state.session.comparisonStrategy || 'none');
  const openComparison = sameComparison ? [...app.querySelectorAll('details[data-comparison-panel][open]')].map(item => item.dataset.comparisonPanel) : null;
  const openDetails = samePage ? [...app.querySelectorAll('details[data-breakdown][open]')].map(item => item.dataset.breakdown) : [];
  render(app, state, applyLocalOverrides(base, effectiveOverrides), effectiveOverrides, meta);
  if (app.dataset) {
    app.dataset.renderedPage = state.pageId;
    app.dataset.comparisonMode = state.session.comparisonStrategy || 'none';
    if (openComparison) app.querySelectorAll('details[data-comparison-panel]').forEach(item => { item.open = openComparison.includes(item.dataset.comparisonPanel); });
    app.dataset.customerView = String(state.customerView);
    app.querySelectorAll('details[data-breakdown]').forEach(item => { item.open = openDetails.includes(item.dataset.breakdown); });
  }
  app.querySelectorAll('.timeline-rail[id]').forEach(rail => {
    const previous = railPositions.get(rail.id);
    if (resetRails.includes(rail.id)) {
      // A new phase start may be later than the other phases' starts. Keep that
      // deliberate dependent-year reset visible, without scrolling normal selections.
      const selected = rail.querySelector('[aria-selected="true"]');
      if (selected) rail.scrollLeft = selected.offsetLeft - rail.firstElementChild.offsetLeft;
    } else if (samePage && previous && previous.context === rail.dataset.scrollContext) {
      rail.scrollLeft = previous.left;
    } else {
      const selected = rail.querySelector('[aria-selected="true"]');
      if (selected) rail.scrollLeft += selected.getBoundingClientRect().left - rail.getBoundingClientRect().left - (rail.clientWidth - selected.offsetWidth) / 2;
    }
  });
  if (!samePage) {
    window.scrollTo(0, 0);
    document.querySelector?.('.ava-front')?.scrollTo(0, 0);
    const title = document.getElementById('page-title');
    if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
  }
  if (focus?.id) {
    const nextTarget = document.getElementById(focus.id);
    if (nextTarget) {
      nextTarget.focus({ preventScroll: true });
      if (focus.start != null && typeof nextTarget.setSelectionRange === 'function') nextTarget.setSelectionRange(focus.start, focus.end ?? focus.start);
    }
  }
}
function openCustomerView() {
  if (state.session.scenario !== 'unified') { state.customerView = true; return; }
  const codes=customerSummaryCodes(state.session,official);
  const available=customerSummaryPickerYears(state.session,official,codes);
  const previous=(state.session.summaryYears || []).filter(y=>available.includes(y));
  const suggested=customerSummaryTimeline({...state.session,summaryYears:undefined},official,codes);
  const chosen=[...new Set(previous)].slice(0,4);
  for (const year of suggested) {
    if(chosen.length>=4) break;
    const nearest=available.filter(y=>!chosen.includes(y)).sort((a,b)=>Math.abs(a-year)-Math.abs(b-year)||a-b)[0];
    if(nearest!=null) chosen.push(nearest);
  }
  state.summaryPicker={years:chosen.sort((a,b)=>a-b)};
}
function makeHoldingId(method) { return `${method}-${crypto.randomUUID()}`; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function collectEditedOverrides(base) {
  const next = clone(base);
  const page = document.querySelector('#edit-title')?.closest('[data-edit-page]');
  const pageId = page?.dataset.editPage || state.pageId;
  next.pages ||= {};
  next.pages[pageId] = { ...(next.pages[pageId] || {}), title: document.querySelector('#edit-title').value, subtitle: document.querySelector('#edit-subtitle').value };
  const visible = document.querySelector('#edit-visible');
  if (visible) next.pages[pageId].hidden = !visible.checked;
  if (pageId.startsWith('LOCAL_')) {
    const custom = (next.customPages || []).find(item => item.page_id === pageId);
    if (custom) {
      const { type, media } = readPageMedia(custom);
      Object.assign(custom, { title: document.querySelector('#edit-title').value, subtitle: document.querySelector('#edit-subtitle').value, content: document.querySelector('#edit-content')?.value || '', page_type: type, media, updatedAt: new Date().toISOString() });
    }
  }
  document.querySelectorAll('[data-edit-card]').forEach(field => {
    next.cards ||= {};
    next.cards[field.dataset.editCard] = { ...(next.cards[field.dataset.editCard] || {}), [field.dataset.editPart]: field.value };
  });
  return next;
}
const v150Pages = ['LIFESTYLE','MINDSET','P1','P2','GAP','CONCERNS','P3','P4','P7','P6','P11','P5','P12'];
function nextJourney(page, fallback) { const row=official?.journey?.find(x=>/^page\d+$/.test(x.record_id) && x.page_id===page && x.enabled!==false); const from=v150Pages.indexOf(page), to=v150Pages.indexOf(row?.next_page); return from>=0 && to>from ? row.next_page : fallback; }

function selectTargetYear() {
  const result = resolveTargetYear(supportedYears(official,'none'), state.session.currentAge, state.session.targetAge);
  state.session.policyYear = result.year;
  state.session.targetYearFallback = result.message;
}
function nextPage() {
  if (state.pageId === 'P3' && targetAgeInvalid(state.session)) { state.session.targetAgeError = true; draw(); return; }
  if (state.pageId === 'P3') state.session.targetAgeError = false;
  if (state.pageId === 'P3' && getCustomerAge(state) == null) {
    state.session.ageError = true;
    draw();
    document.querySelector('#customer-age')?.focus();
    return;
  }
  if (state.session.scenario === 'unified') { const next = {P3:'P4',P4:'P7',P7:'P6',P6:'P11',P11:'P5',P5:'P12'}[state.pageId]; if (next) { if (state.pageId==='P3' && !state.session.targetYearInitialized) { selectTargetYear(); state.session.targetYearInitialized=true; } goTo(state,nextJourney(state.pageId,next)); draw(); return; } }
  const flow = applyLocalOverrides(official || {}, overrides).flow || [];
  const current = flow.findIndex(page => page.page_id === state.pageId);
  const next = flow.slice(current + 1).find(page => page.enabled !== false && (page.page_id !== 'CONCERNS' || state.session.scenario === 'unified') && (state.session.scenario !== 'unified' || page.page_type !== 'scenario'));
  if (next) goTo(state, next.page_id);
  draw();
}
function updateField(target) {
  const value = target.dataset.field === 'goalReason' ? target.value : readInputValue(target);
  applySessionInput(state.session, target, value);
  if (target.hasAttribute('data-market-principal')) state.session.marketPrincipal = value;
  if (target.dataset.phaseAnnual) {
    const id = Number(target.dataset.phaseAnnual);
    const items = Array.isArray(state.session.savingPhases) ? state.session.savingPhases.map(item => ({ ...item })) : [{ id: 1, annualContribution: state.session.annualContribution, strategyCode: null, withdrawalPolicyYear: null }];
    const index = items.findIndex(item => item.id === id);
    if (index >= 0) items[index].annualContribution = value;
    state.session.savingPhases = items;
  }
}

function updateP3Live() {
  updateP3LiveDom(state.session, selector => document.querySelector(selector));
}

function marketSimulationReady() {
  const keys = [...new Set((state.session.investmentTools || []).flatMap(tool => tool === 'stock' ? ['hsi'] : tool === 'etf' ? ['tracker2800', 'spy', 'qqq'] : []))];
  const key = keys.includes(state.session.marketHistorySeries) ? state.session.marketHistorySeries : keys[0];
  const series = normalizedMarketSeries(key);
  const years = series?.observations.map(item => item.year) || [];
  const startYear = years.includes(String(state.session.marketStartYear)) ? String(state.session.marketStartYear) : years[0];
  const endYear = years.includes(String(state.session.marketEndYear)) ? String(state.session.marketEndYear) : years[years.length - 1];
  return Boolean(simulateMarketHistory({ seriesKey: key, principal: state.session.marketPrincipal, startYear, endYear }).available);
}

function updateMarketSimulatorLive() {
  const series = normalizedMarketSeries(state.session.marketHistorySeries);
  const points = series?.observations || [];
  const start = points.find(item => item.year === String(state.session.marketStartYear));
  const end = points.find(item => item.year === String(state.session.marketEndYear));
  for (const [role, point] of [['start', start], ['end', end]]) {
    const marker = document.querySelector(`[data-market-marker="${role}"]`);
    const plotted = point && document.querySelector(`[data-market-point-year="${point.year}"]`);
    if (marker && plotted) {
      marker.setAttribute('cx', plotted.getAttribute('cx'));
      marker.setAttribute('cy', plotted.getAttribute('cy'));
    }
  }
  const summary = document.querySelector('[data-market-result]');
  if (summary) {
    const wasOpen = summary.querySelector('details[data-breakdown="market"]')?.open;
    summary.innerHTML = marketSimulatorResult(state);
    const details = summary.querySelector('details[data-breakdown="market"]');
    if (details) details.open = !!wasOpen;
  }
}

function updateP5Live() {
  document.querySelectorAll('[data-phase-total]').forEach(node => {
    const input = document.querySelector(`[data-phase-annual='${node.dataset.phaseTotal}']`);
    const amount = parseMoney(input?.value);
    node.textContent = Number.isFinite(amount) && amount > 0 ? formatMoney(amount * 5) : '—';
  });
}

function readPageMedia(page) {
  const type = document.querySelector('#edit-page-type')?.value || page?.page_type || 'content';
  const fields = [...document.querySelectorAll('[data-media-index]')];
  const media = [];
  fields.forEach(field => {
    const index = Number(field.dataset.mediaIndex);
    media[index] ||= {};
    media[index][field.dataset.mediaPart] = field.value;
  });
  return { type, media: media.slice(0, MEDIA_LIMITS[type] || 0).map((item, index) => normalizeMedia({ ...item, displayOrder: index }, type)) };
}

async function restoreBackup(file) {
  try {
    const result = validatePortableBackup(JSON.parse(await file.text()));
    if (!result.valid) { window.alert(result.message); return; }
    overrides = result.data;
    saveOverrides(overrides); state.pageId = 'LIFESTYLE'; state.history = []; state.mode = 'use'; draw();
  } catch { window.alert('備份檔案無法讀取。'); }
}

app.addEventListener('input', event => {
  const target = event.target;
  if (entryMode === ENTRY_MODES.admin) {
    if (target.matches('[data-admin-field]')) app.dataset.adminDirty = 'true';
    return;
  }
  const liveField = target.matches('[data-field], [data-assumption], [data-holding-field], [data-phase-annual], [data-market-principal]');
  const p3Editing = state.pageId === 'P3' && liveField;
  const p5Editing = ['P5','P7'].includes(state.pageId) && target.matches('[data-phase-annual]');
  const marketEditing = state.pageId === 'S2_MARKET' && target.matches('[data-market-principal]');
  if (p3Editing) {
    handleP3InputEvent({ state: state.session, session: state.session, target, querySelector: selector => document.querySelector(selector) });
    if (target.matches('[data-market-principal]')) { state.session.marketPrincipal = readInputValue(target); updateMarketSimulatorLive(); }
    const outcome = app.querySelector('[data-target-age-outcome]'); const fixedTotal=app.querySelector('[data-fixed-total]');
    if (fixedTotal) {
      const items=state.session.assumptions?.fixedDeposits || [];
      const valid=items.length && items.every(x=>x.principal!=null && x.termYears>0 && x.annualRate!=null);
      fixedTotal.textContent=valid ? '今期到期合計 HK$ '+Math.round(items.reduce((a,x)=>a+Number(x.principal)*(1+Number(x.annualRate)/100)**Number(x.termYears),0)).toLocaleString('en-US') : '';
    }
    if (outcome) outcome.innerHTML = targetAgeOutcome(state.session, official || {}, previewOverrides || overrides, {compact: true});
    return;
  }
  if (target.matches('[data-money-input]')) formatMoneyInputElement(target);
  updateField(target);
  if (state.pageId === 'GAP' && target.dataset.field === 'targetAge') { const node = app.querySelector('[data-age-timeline]'); if (node) node.textContent = `${state.session.currentAge ?? '目前年齡未輸入'} → ${state.session.targetAge ?? '目標年齡未輸入'}`; }
  if (state.pageId === 'GAP') { const result = app.querySelector('[data-gap-result]'); if (result) result.innerHTML = gapResult(state.session, official, previewOverrides || overrides); }
  if (p3Editing) { updateP3Live(); return; }
  if (p5Editing) { updateP5Live(); const section=app.querySelector('[data-v150-comparison]'); if(section) section.innerHTML=phaseComparison(state, official || {}); return; }
  if (marketEditing) { updateMarketSimulatorLive(); return; }
  if (!liveField) return;
});
// Also enforce exclusive disclosures on browsers without native details[name] support.
app.addEventListener('toggle', event => {
  const panel=event.target;
  if (panel.isConnected && panel.matches?.('details[data-comparison-panel]') && panel.open) {
    app.querySelectorAll('details[data-comparison-panel]').forEach(other => { if (other!==panel) other.open=false; });
  }
}, true);
app.addEventListener('click', event => {
  const control = event.target.closest('[data-action]'); if (!control) return;
  const action = control.dataset.action;
  if (state.session.scenario === 'unified' && state.pageId === 'P3') app.querySelectorAll('details[data-optional]').forEach(item => { state.session.optionalOpen[item.dataset.optional] = item.open; });
  if (entryMode === ENTRY_MODES.admin && action === 'admin-tab') { switchAdminTab(app, control.dataset.domain); return; }
  if (entryMode === ENTRY_MODES.admin && action === 'admin-record') { switchAdminRecord(app, control.dataset.domain, control.value); return; }
  if (entryMode === ENTRY_MODES.admin && action === 'admin-reset') { resetAdminTab(app); return; }
  if (action === 'select-scenario') {
    const choice = control.dataset.value;
    const destination = scenarioRoute(official, choice);
    if (state.pageId === 'START' && destination) {
      state.session.scenario = choice;
      state.session.currentMethod = null;
      state.session.investmentTools = [];
      state.session.scenarioGoals = [];
      state.session.marketResponse = null;
      state.session.maturityResponse = null;
      state.session.maturityHorizon = 5;
      state.session.mixedFocus = null;
      state.session.marketHistorySeries = 'hsi';
      state.session.marketHistoryYear = null;
      state.session.marketPrincipal = 100000;
      state.session.marketStartYear = '2016';
      state.session.marketEndYear = '2025';
      goTo(state, destination);
    }
  }
  if (action === 'toggle-lifestyle' && state.pageId === 'LIFESTYLE' && ['enjoy','work','family','future'].includes(control.dataset.value)) { const choices = state.session.lifestyles || []; state.session.lifestyles = choices.includes(control.dataset.value) ? choices.filter(x => x !== control.dataset.value) : [...choices, control.dataset.value]; }
  if (action === 'continue-lifestyle' && state.pageId === 'LIFESTYLE') goTo(state, nextJourney('LIFESTYLE', overrides.pages?.MINDSET?.hidden ? 'P1' : 'MINDSET'));
  if (action === 'continue-gap' && state.pageId === 'GAP') { const age = getCustomerAge(state); state.session.ageError = age == null || !Number.isInteger(age) || age > 120; state.session.targetAgeError = targetAgeInvalid(state.session); if (!state.session.ageError && !state.session.targetAgeError) goTo(state, 'P3'); else draw(); }
  if (state.pageId === 'MINDSET') {
    if (action === 'toggle-mindset') state.session.mindsets = toggleChoice(state.session.mindsets || [], control.dataset.value, MINDSETS);
    if (action === 'continue-mindset') goTo(state, nextJourney('MINDSET','P1'));
  }
  if (action === 'toggle-unified-tool' && state.pageId === 'P1') {
    const key = control.dataset.value;
    if (['cash', 'fixed_deposit', 'market', 'saving_plan'].includes(key)) {
      const choices = state.session.selectedTools || [];
      const selected = !choices.includes(key);
      state.session.selectedTools = selected ? [...choices, key] : choices.filter(item => item !== key);
      if (key === 'fixed_deposit' || key === 'market') state.session.optionalOpen[key] = selected;
    }
  }
  if (action === 'continue-unified-tools' && state.pageId === 'P1' && state.session.selectedTools.length) { state.session.currentMethod = 'cash'; goTo(state, nextJourney('P1','P2')); }
  if (action === 'select-unified-purpose' && state.pageId === 'P2' && ['flexibility','growth_income','future','stability'].includes(control.dataset.value)) {
    toggleUnifiedPurpose(state.session, control.dataset.value);
  }
  if (action === 'select-confidence' && state.pageId === 'P2' && ['confident','partial','uncertain','uncalculated'].includes(control.dataset.value)) state.session.confidence = state.session.confidence === control.dataset.value ? null : control.dataset.value;
  if (action === 'continue-unified-purpose' && state.pageId === 'P2') goTo(state, nextJourney('P2','GAP'));
  if (action === 'toggle-concern' && state.pageId === 'CONCERNS' && ['market','deposit','income'].includes(control.dataset.value)) { const selected = state.session.concerns || []; state.session.concerns = selected.includes(control.dataset.value) ? selected.filter(item => item !== control.dataset.value) : [...selected, control.dataset.value]; }
  if (action === 'continue-concerns' && state.pageId === 'CONCERNS') goTo(state, nextJourney('CONCERNS','P3'));
  if (action === 'market-view-full') state.session.marketChartView = 'full';
  if (action === 'market-view-period') state.session.marketChartView = 'period';
  if (action === 'toggle-investment-tool' && state.pageId === 'S2_TOOLS') state.session.investmentTools = toggleChoice(state.session.investmentTools, control.dataset.value, INVESTMENT_TOOLS);
  if (action === 'continue-investment-tools' && state.pageId === 'S2_TOOLS') {
    const path = investmentPath(state.session.investmentTools);
    if (path) goTo(state, scenarioRoute(official, path === 'S2_MIXED' ? 'scenario2_market' : `scenario2_${path.slice(3).toLowerCase()}`));
  }
  if (action === 'select-market-history-series' && (state.pageId === 'S2_MARKET' || (state.pageId === 'P3' && state.session.scenario === 'unified')) && SCENARIO2_MARKET_HISTORY[control.dataset.value]) {
    state.session.marketHistorySeries = control.dataset.value;
    const series = normalizedMarketSeries(control.dataset.value);
    for (const key of ['marketStartYear','marketEndYear']) { const previous = String(state.session[key] || ''); const rows = series?.observations || []; const match = rows.find(item => item.year === previous) || rows.find(item => item.year.slice(0,7) === previous.slice(0,7)); if (match) state.session[key] = match.year; }
  }
  if (action === 'select-market-history-year' && state.pageId === 'S2_MARKET' && /^20\d{2}$/.test(control.dataset.value)) state.session.marketHistoryYear = control.dataset.value;
  if (action === 'select-market-response' && state.pageId === 'S2_MARKET' && ['hold', 'reduce', 'wait'].includes(control.dataset.value)) state.session.marketResponse = control.dataset.value;
  if (action === 'select-maturity-response' && state.pageId === 'S2_MATURITY' && ['renew', 'compare', 'switch', 'later'].includes(control.dataset.value)) state.session.maturityResponse = control.dataset.value;
  if (action === 'select-maturity-horizon' && state.pageId === 'S2_MATURITY' && [1, 2, 5, 10, 15].includes(Number(control.dataset.value))) state.session.maturityHorizon = Number(control.dataset.value);
  if (action === 'select-mixed-focus' && state.pageId === 'S2_MIXED' && ['market', 'maturity'].includes(control.dataset.value)) state.session.mixedFocus = control.dataset.value;
  if (action === 'toggle-goal' && state.pageId === 'S3_GOALS') state.session.scenarioGoals = toggleChoice(state.session.scenarioGoals, control.dataset.value, SCENARIO_GOALS);
  if (action === 'continue-goals' && state.pageId === 'S3_GOALS' && state.session.scenarioGoals.length) goTo(state, scenarioRoute(official, 'scenario3_goals'));
  if (action === 'continue-market-to-maturity' && state.pageId === 'S2_MARKET' && marketSimulationReady()) goTo(state, scenarioRoute(official, 'scenario2_maturity'));
  if (action === 'continue-maturity-to-mixed' && state.pageId === 'S2_MATURITY' && state.session.maturityResponse) goTo(state, scenarioRoute(official, 'scenario2_mixed'));
  if (action === 'continue-scenario2-to-saving' && ((state.pageId === 'S2_MARKET' && marketSimulationReady() && !state.session.investmentTools.some(key => key === 'fixed_deposit' || key === 'bond')) || (state.pageId === 'S2_MATURITY' && state.session.maturityResponse && !state.session.investmentTools.some(key => key === 'stock' || key === 'etf')) || (state.pageId === 'S2_MIXED' && state.session.mixedFocus))) goTo(state, scenarioRoute(official, 'scenario2_to_saving'));
  if (action === 'continue-scenario3-to-saving' && state.pageId === 'S3_TRADEOFF') goTo(state, scenarioRoute(official, 'scenario3_to_saving'));
  if (action === 'select-method') { state.session.currentMethod = control.dataset.value; goTo(state, 'P2'); }
  if (action === 'select-purpose') { state.session.purpose = control.dataset.value; state.session.purposes = null; goTo(state, 'P3'); }
  if (action === 'add-holding' && state.pageId === 'P3') {
    const method = control.dataset.holdingMethod;
    const items = Array.isArray(state.session.assumptions[method]) ? state.session.assumptions[method] : [];
    state.session.assumptions[method] = [...items, { id: makeHoldingId(method), principal: null, termYears: null, annualRate: null }];
  }
  if (action === 'remove-holding' && state.pageId === 'P3') {
    const method = control.dataset.holdingMethod;
    const index = Number(control.dataset.holdingIndex);
    state.session.assumptions[method] = (state.session.assumptions[method] || []).filter((_, itemIndex) => itemIndex !== index);
  }
  if (action === 'next') nextPage();
  if (action === 'back') goBack(state);
  if (action === 'select-year') { state.session.policyYear = Number(control.dataset.value); state.session.targetYearFallback = ''; }
  if (action === 'comparison-mode' && ['P6','P12'].includes(state.pageId)) {
    if (control.dataset.value === 'auto') state.session.comparisonStrategy = 'none';
    else {
      const first = phaseStrategyChoices(official).find(x => x.strategy_code !== 'none');
      if (first) {
        state.session.comparisonStrategy = first.strategy_code;
        if (Number(state.session.policyYear)<first.policyYear) state.session.policyYear=supportedYears(official,'none').find(year=>year>=first.policyYear) ?? state.session.policyYear;
      }
    }
  }
  if (action === 'v150-strategy' && ['P6','P12'].includes(state.pageId)) { const code=control.dataset.value; if (code==='none' || official?.strategies?.some(x=>x.strategy_code===code)) { state.session.comparisonStrategy=code;
    const start=Number(official?.strategies?.find(x=>x.strategy_code===code)?.start_year);
    if (code!=='none' && Number(state.session.policyYear)<start) state.session.policyYear=supportedYears(official,'none').find(year=>year>=start) ?? state.session.policyYear;
  } }
  if (['part-strategy','part-year'].includes(action) && state.pageId==='P12') {
    const id=Number(control.dataset.part), passive=(state.session.comparisonStrategy || 'none')!=='none';
    const choices=independentSelections(state.session,official,passive);
    const choice=choices[id];
    if (choice) {
      state.session.partComparisons ||= {};
      const saved=state.session.partComparisons[id] || {};
      if (action==='part-strategy') {
        const point=phaseStrategyChoices(official).find(p=>p.strategy_code===control.dataset.value && p.strategy_code!=='none');
        if (point) state.session.partComparisons[id]={...saved,code:point.strategy_code,year:choice.year >= point.policyYear && supportedYears(official,point.strategy_code).includes(choice.year) ? choice.year : point.policyYear};
      } else if (choice.years.includes(Number(control.dataset.value))) {
        state.session.partComparisons[id]={...saved,code:choice.code,year:Number(control.dataset.value)};
      }
    }
  }
  if (action === 'select-withdrawal-start') {
    selectPhaseWithdrawal(state.session, Number(control.dataset.phaseId || 1), control.dataset.strategyCode, official);
  }
  if (action === 'select-withdrawal-year') selectPhaseWithdrawalYear(state.session, Number(control.dataset.phaseId || 1), control.dataset.value, official);
  if (action === 'add-saving-phase' && state.pageId === 'P5') activateSavingPhase(state.session);
  if (action === 'remove-saving-phase' && state.pageId === 'P5') removeSavingPhase(state.session, Number(control.dataset.phaseId));
  if (action === 'select-strategy') state.session.strategyCode = control.dataset.value;
  if (state.customerView && state.session.scenario==='unified' && ['summary-year','summary-mode','summary-strategy'].includes(action)) {
    const session=state.session, codes=customerSummaryCodes(session,official), id=Number(control.dataset.part);
    if(action==='summary-year') {
      const year=Number(control.dataset.value);
      if(customerSummaryTimeline(session,official,codes).includes(year)) session.summaryYear=year;
    } else if(Object.hasOwn(codes,id)) {
      session.summaryCodes={...codes};
      session.summaryIncomeCodes ||= {};
      const points=phaseStrategyChoices(official).filter(p=>p.strategy_code!=='none');
      if(action==='summary-mode') {
        if(codes[id]!=='none') session.summaryIncomeCodes[id]=codes[id];
        const preferred=session.summaryIncomeCodes[id];
        session.summaryCodes[id]=control.dataset.value==='auto' ? 'none' : (points.find(p=>p.strategy_code===preferred)?.strategy_code || points[0]?.strategy_code || 'none');
      } else if(points.some(p=>p.strategy_code===control.dataset.value)) {
        session.summaryCodes[id]=control.dataset.value;
        session.summaryIncomeCodes[id]=control.dataset.value;
      }
    }
  }
  if (action === 'customer-view') openCustomerView();
  if (state.summaryPicker && action === 'pick-summary-year') {
    const year=Number(control.dataset.value);
    const allowed=customerSummaryPickerYears(state.session,official,customerSummaryCodes(state.session,official));
    const years=state.summaryPicker.years;
    if(allowed.includes(year)) state.summaryPicker.years=years.includes(year) ? years.filter(y=>y!==year) : years.length<4 ? [...years,year].sort((a,b)=>a-b) : years;
  }
  if (action === 'cancel-summary-picker') state.summaryPicker=null;
  if (action === 'confirm-summary-picker' && state.summaryPicker?.years.length) {
    state.session.summaryYears=[...state.summaryPicker.years];
    state.summaryPicker=null; state.customerView=true;
  }
  if (action === 'close-customer') { state.customerView = false; delete state.session.summaryCodes; delete state.session.summaryIncomeCodes; delete state.session.summaryYear; }
  if (action === 'print') exportCustomerView();
  if (action === 'poster-save' || action === 'poster-share') exportPosterPng({session:state.session, images:lifestyleImages(official || {}), labels:lifestyleLabels(official || {}, previewOverrides || overrides), outcome:state.session.scenario === 'unified' ? savingComparisonPosterOutcome(state, official || {}) : targetAgeOutcome(state.session,official || {},previewOverrides || overrides), share:action === 'poster-share'}).catch(error => window.alert(`無法產生圖片：${error.message}`));
  if (action === 'backup') downloadPortableBackup(overrides);
  if (action === 'reconnect-media') window.alert('雲端媒體服務尚未連接，請先完成 AVA Platform 授權。');
  if (action === 'preview') { previewOverrides = collectEditedOverrides(overrides); state.mode = 'preview'; draw(); return; }
  if (action === 'return-edit') { state.mode = 'edit'; draw(); return; }
  if (action === 'save-preview') { overrides = previewOverrides || overrides; previewOverrides = null; saveOverrides(overrides); state.mode = 'use'; draw(); return; }
  if (action === 'market-admin' && entryMode === ENTRY_MODES.admin) { marketAdmin(control.dataset.mode); return; }
  if (action === 'publish-admin' && entryMode === ENTRY_MODES.admin) { publishAdmin(); return; }
  if (action === 'save-override') {
    const pageId = document.querySelector('#edit-title')?.closest('[data-edit-page]')?.dataset.editPage || state.pageId;
    overrides = collectEditedOverrides(overrides);
    saveOverrides(overrides); state.mode = 'use';
    if (overrides.pages[pageId].hidden) {
      const firstVisible = applyLocalOverrides(official || {}, overrides).flow.find(page => page.page_type !== 'scenario');
      state.pageId = firstVisible?.page_id || 'MINDSET'; state.history = [];
    }
  }
  if (action === 'move-page') {
    const flow = applyLocalOverrides(official || {}, overrides).flow;
    const index = flow.findIndex(page => page.page_id === state.pageId);
    const targetIndex = index + Number(control.dataset.direction);
    if (index >= 0 && targetIndex >= 0 && targetIndex < flow.length) {
      overrides.pages ||= {};
      const current = flow[index]; const target = flow[targetIndex];
      overrides.pages[current.page_id] = { ...(overrides.pages[current.page_id] || {}), order: target.order };
      overrides.pages[target.page_id] = { ...(overrides.pages[target.page_id] || {}), order: current.order };
      saveOverrides(overrides);
    }
  }
  if (action === 'add-page') {
    overrides.customPages ||= [];
    const id = `LOCAL_${Date.now()}`;
    const now = new Date().toISOString();
    overrides.customPages.push({ page_id: id, page_type: 'content', title: '自訂對話頁', subtitle: '只在此裝置顯示的內容。', content: '', media: [], order: 3.5 + overrides.customPages.length / 100, enabled: true, localOnly: true, createdAt: now, updatedAt: now });
    saveOverrides(overrides); state.pageId = id; state.mode = 'edit';
  }
  if (action === 'add-media-page') {
    overrides.customPages ||= [];
    const id = `LOCAL_${Date.now()}`; const now = new Date().toISOString();
    const type = control.dataset.mediaType === MEDIA_TYPES.video ? MEDIA_TYPES.video : MEDIA_TYPES.image;
    overrides.customPages.push({ page_id: id, page_type: type, title: type === MEDIA_TYPES.image ? 'Image 媒體頁' : 'Video 媒體頁', subtitle: '只在此裝置保存的媒體內容。', content: '', media: [normalizeMedia({ displayOrder: 0 }, type)], order: 3.5 + overrides.customPages.length / 100, enabled: true, localOnly: true, createdAt: now, updatedAt: now });
    saveOverrides(overrides); state.pageId = id; state.mode = 'edit';
  }
  if (action === 'add-media-reference') {
    const page = (overrides.customPages || []).find(item => item.page_id === state.pageId);
    if (page) {
      const type = page.page_type === MEDIA_TYPES.video ? MEDIA_TYPES.video : MEDIA_TYPES.image;
      if ((page.media || []).length < MEDIA_LIMITS[type]) page.media = [...(page.media || []), normalizeMedia({ displayOrder: page.media?.length || 0 }, type)];
      page.updatedAt = new Date().toISOString(); saveOverrides(overrides);
    }
  }
  if (action === 'delete-page' && state.pageId.startsWith('LOCAL_')) {
    overrides.customPages = (overrides.customPages || []).filter(page => page.page_id !== state.pageId);
    saveOverrides(overrides); state.pageId = 'LIFESTYLE'; state.history = []; state.mode = 'use';
  }
  if (action === 'restore-defaults') { overrides = {}; saveOverrides(overrides); state.mode = 'use'; state.pageId = 'LIFESTYLE'; state.history = []; }
  // A start selection already resets the dependent policy year, even on reselect.
  draw(null, action === 'select-withdrawal-start' ? [Number(control.dataset.phaseId || 1) === 1 ? 'withdrawal-explore-rail' : `withdrawal-explore-rail-${control.dataset.phaseId}`] : []);
});

app.addEventListener('change', event => {
  if (event.target.matches('[data-preview-strategy]')) { state.session.previewStrategyCode = event.target.value || null; draw(); return; }
  if (event.target.matches('[data-market-start]')) state.session.marketStartYear = event.target.value;
  if (event.target.matches('[data-market-end]')) state.session.marketEndYear = event.target.value;
  if (event.target.matches('[data-market-start], [data-market-end]') && (state.pageId === 'S2_MARKET' || (state.pageId === 'P3' && state.session.scenario === 'unified'))) { state.session.marketChartView = 'period'; draw(); }
  if (entryMode === ENTRY_MODES.admin && event.target.matches('[data-admin-journey-page]')) {
    updateJourneyNavigator(app, event.target.value);
    openJourneyRecord(app);
    return;
  }
  if (entryMode === ENTRY_MODES.admin && event.target.matches('[data-admin-journey-record]')) {
    openJourneyRecord(app);
    return;
  }
  if (entryMode === ENTRY_MODES.admin && event.target.matches('[data-admin-record-select]')) {
    switchAdminRecord(app, event.target.dataset.adminRecordSelect, event.target.value);
  }
});


function showMarketPoint(event) {
  const chart = event.target.closest('[data-market-chart]'); if (!chart) return;
  const svg = chart.querySelector('svg'); const box = svg.getBoundingClientRect();
  const x = Math.max(0, Math.min(600, (event.clientX - box.left) / box.width * 600));
  const nodes = [...svg.querySelectorAll('[data-market-point-year]')];
  const point = nodes.reduce((best, item) => !best || Math.abs(Number(item.getAttribute('cx')) - x) < Math.abs(Number(best.getAttribute('cx')) - x) ? item : best, null);
  if (!point) return;
  const series = normalizedMarketSeries(chart.dataset.series); const entry = series?.observations.find(item => item.year === chart.dataset.entry);
  const date = point.dataset.marketPointYear; const value = Number(point.dataset.value);
  const dateText = chart.dataset.frequency === 'monthly' && date.endsWith('-01') && date !== series?.dataThroughDate ? date.slice(0,7) : date;
  const change = entry?.value ? `${((value / entry.value - 1) * 100).toFixed(2)}%` : '—';
  const tip = chart.querySelector('[data-market-tooltip]'); tip.textContent = `${dateText} · ${chart.dataset.label} · ${chart.dataset.valueLabel} ${value.toLocaleString('en-US', { maximumFractionDigits: 10 })} · ${change}`; tip.hidden = false;
  const half = tip.offsetWidth / 2; const px = Number(point.getAttribute('cx')) / 600 * box.width; tip.style.left = `${Math.max(half, Math.min(box.width - half, px))}px`;
  const cross = chart.querySelector('[data-crosshair]'); cross.removeAttribute('hidden'); cross.setAttribute('x1',point.getAttribute('cx')); cross.setAttribute('x2',point.getAttribute('cx'));
}
app.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' || event.buttons) showMarketPoint(event); });
app.addEventListener('pointerdown', showMarketPoint);

app.addEventListener('keydown', event => {
  if (entryMode === ENTRY_MODES.admin) handleAdminTabKeydown(app, event);
});

app.addEventListener('change', event => {
  if (event.target.matches('#restore-backup') && event.target.files?.[0]) restoreBackup(event.target.files[0]);
  if (entryMode === ENTRY_MODES.admin && event.target.matches('[data-admin-field]')) app.dataset.adminDirty = 'true';
});

document.querySelector('#customer-view-button').addEventListener('click', () => { openCustomerView(); draw(); });
document.querySelector('#edit-toggle').addEventListener('click', () => { state.mode = state.mode === 'edit' ? 'use' : 'edit'; draw(); });
document.querySelector('#reset-session').addEventListener('click', () => location.reload());

async function marketAdmin(mode) {
  const status = document.querySelector('#market-admin-status');
  if (!status || !adminAuthorization?.adminSessionProof) return;
  status.textContent = '正在檢查…';
  try {
    const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'market_admin', mode, appId: '5pay', adminSessionProof: adminAuthorization.adminSessionProof }) });
    const payload = await response.json();
    if (!response.ok || payload.success !== true) throw new Error('無法完成，請檢查授權及設定');
    if (mode === 'diagnostics' && payload.configured === false) { status.textContent = 'Futu 憑證尚未設定。'; return; }
    const current = payload.status || {};
    const dates = Object.entries(current.cutoffs || {}).map(([instrument, date]) => `${instrument} ${date}`).join(' · ');
    const permission = payload.permissions ? `行情授權 ${payload.permissions.open_api_granted ? '已開啟' : '未開啟'} · 歷史額度 ${payload.permissions.history_kline_limit}。` : '';
    status.textContent = `${permission}狀態 ${current.status || '—'} · 上次成功 ${current.last_success || '—'}${dates ? ` · ${dates}` : ''}${current.error ? ` · ${current.error}` : ''}`;
  } catch (error) { status.textContent = '未能完成市場資料操作，請檢查 Admin 授權、資料來源及設定。'; }
}

async function publishAdmin() {
  try {
    const status = document.querySelector('#admin-publish-status'); if (status) status.textContent = '驗證並發佈中…';
    const expectedRevision = official?.revision || official?.version?.revision || '';
    await publishOfficial(adminAuthorization.adminSessionProof, readChangedAdminPayload(app), expectedRevision);
    const result = await loadOfficialData(); official = result.official; meta = result;
    renderAdmin(app, official, { message: 'Official 設定已發佈；User/local overrides 保持不變。' });
  } catch (error) {
    const status = document.querySelector('#admin-publish-status');
    if (status) status.textContent = `發佈失敗：${error.message}。未確認的 UI 變更仍然保留。`;
  }
}

async function startAdmin() {
  const params = new URLSearchParams(location.search);
  const launchTicket = params.get('avaAdminLaunch');
  const launchNonce = params.get('avaAdminLaunchNonce');
  if (!launchTicket || !launchNonce) { renderAdmin(app, {}, { error: '缺少完整的一次性 AVA Admin launch。' }); return; }
  try {
    adminAuthorization = await exchangeAdminLaunch({ launchTicket, launchNonce });
    const cleanUrl = new URL(location.href); cleanUrl.searchParams.delete('avaAdminLaunch'); cleanUrl.searchParams.delete('avaAdminLaunchNonce'); history.replaceState(null, '', cleanUrl.href);
    const result = await loadOfficialData(); official = result.official; meta = result;
    renderAdmin(app, official);
  } catch (error) { adminAuthorization = null; renderAdmin(app, {}, { error: error.message }); }
}
async function getSavingServiceWorkerRegistration() {
  if (!shouldRegisterServiceWorker || !('serviceWorker' in navigator)) return null;
  if (serviceWorkerRegistration) return serviceWorkerRegistration;
  try {
    serviceWorkerRegistration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    return serviceWorkerRegistration;
  } catch {
    return null;
  }
}

function waitForInstallingWorker(registration, timeoutMs = 15000) {
  if (registration?.waiting) return Promise.resolve(true);
  const installing = registration?.installing;
  if (!installing) return Promise.resolve(false);
  return new Promise(resolve => {
    let finished = false;
    const finish = value => {
      if (finished) return;
      finished = true;
      installing.removeEventListener('statechange', onStateChange);
      clearTimeout(timer);
      resolve(value);
    };
    const onStateChange = () => {
      if (installing.state === 'installed') {
        requestSkipWaiting(registration);
        finish(true);
      }
      if (installing.state === 'redundant') finish(false);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    installing.addEventListener('statechange', onStateChange);
  });
}

async function forceMandatoryUpdate(registration, deployedBuildId) {
  if (mandatoryUpdateInProgress) return false;
  mandatoryUpdateInProgress = true;
  app.innerHTML = updateStatusMarkup();
  let reloadStarted = false;
  const onControllerChange = () => {
    reloadStarted = reloadOnceForBuild(deployedBuildId);
  };
  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });
  try {
    requestSkipWaiting(registration);
    await registration.update();
    if (!requestSkipWaiting(registration)) await waitForInstallingWorker(registration);
    requestSkipWaiting(registration);
  } catch {
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    mandatoryUpdateInProgress = false;
    return false;
  }
  await new Promise(resolve => setTimeout(resolve, 15000));
  if (!reloadStarted) {
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    mandatoryUpdateInProgress = false;
  }
  return reloadStarted;
}

async function checkLatestShell() {
  const registration = await getSavingServiceWorkerRegistration();
  if (!navigator.onLine) return true;
  let deployed;
  try {
    deployed = await fetchDeploymentMetadata();
  } catch {
    // An incomplete deployment must not replace a known-good shell.
    return true;
  }
  if (!shouldForceUpdate({ online: true, runningBuildId: BUILD_ID, deployedBuildId: deployed.buildId })) {
    registration?.update().catch(() => {});
    return true;
  }
  if (!registration) return false;
  return forceMandatoryUpdate(registration, deployed.buildId);
}

async function startApplication() {
  const allowed = await checkLatestShell();
  if (!allowed) {
    app.innerHTML = updateStatusMarkup();
    return;
  }
  appStarted = true;
  restoreMarketRows();
  fetch(`${ENDPOINT}?action=market_history`).then(response => {
    if (!response.ok) throw new Error('Market history unavailable');
    return response.json();
  }).then(payload => {
    if (payload.ok && installMarketRows(payload.data?.rows)) draw();
  }).catch(() => { /* Keep the last validated local dataset. */ });
  if (entryMode === ENTRY_MODES.admin) startAdmin();
  else {
    draw();
    const cachedOfficial = loadCachedOfficial();
    if (cachedOfficial) { official = cachedOfficial; meta = { source: 'local-cache', stale: true }; draw(); }
    loadOfficialData().then(result => { official = result.official; meta = result; draw(); }).catch(error => { meta = { source: 'error', error }; draw(); });
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && appStarted) checkLatestShell();
});
window.addEventListener('online', () => {
  if (appStarted) checkLatestShell();
});

startApplication();
