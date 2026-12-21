import { activeSavingPhases, calculateOfficial, supportedYears, phaseStrategyChoices } from './calculation.js';
import { normalizeMoneyValue } from './money.js';

// Existing deposits remain separate from new savings. After maturity the
// proceeds are held at 0% unless a new contract is entered.
export function existingFixedValue(session, year) {
  if (!(session.selectedTools || []).includes('fixed_deposit')) return 0;
  const items=session.assumptions?.fixedDeposits || [];
  if (!items.length || items.some(x=>x.principal==null || x.principal==='' || x.termYears==null || x.termYears==='' || x.annualRate==null || x.annualRate==='' || !Number.isFinite(Number(x.principal)) || Number(x.principal)<0 || !Number.isFinite(Number(x.termYears)) || Number(x.termYears)<=0 || !Number.isFinite(Number(x.annualRate)) || Number(x.annualRate)<0)) return null;
  return items.reduce((sum,x)=>sum+Number(x.principal)*(1+Number(x.annualRate)/100)**Math.min(year,Number(x.termYears)),0);
}

// Both paths receive exactly the same annual budget. The saving path allocates
// each active phase's five premiums out of that budget; any remainder stays in
// bank. A budget shortfall is unknown funding, never an implicit extra deposit.
export function compareAtYear({session, year, official, strategyCode='none'}) {
  const n=Number(year), deposit=normalizeMoneyValue(session.assumptions?.existingDeposit), annual=normalizeMoneyValue(session.annualContribution);
  const rawRate=session.assumptions?.cashRate;
  const rate=rawRate == null || rawRate === '' ? 0 : Number(rawRate)/100;
  if (!Number.isInteger(n) || n<=0 || deposit==null || annual==null || !Number.isFinite(rate) || rate<0) return {available:false,reason:'請輸入銀行存款、每年儲蓄及有效年齡。'};
  const phases=activeSavingPhases(session);
  if (phases.some(p=>p.annualContribution==null)) return {available:false,reason:'請輸入每份的每年安排金額。'};
  let bank=deposit, savingBank=deposit;
  for(let t=1;t<=n;t++) {
    const premium=phases.reduce((sum,p)=>sum+(t>p.offset && t<=p.offset+5 ? (p.annualContribution ?? 0) : 0),0);
    if(premium>annual) return {available:false,reason:'部分期數保費高於每年儲蓄，資金來源未足夠確認，暫不能作相同本金比較。'};
    bank=bank*(1+rate)+annual;
    savingBank=savingBank*(1+rate)+annual-premium;
  }
  const started=phases.filter(p=>n>p.offset);
  const auto=started.map(p=>calculateOfficial({annualContribution:p.annualContribution,policyYear:n-p.offset,strategyCode:'none',official}));
  const complete=auto.length>0 && auto.every(x=>x.available);
  const saving=complete ? savingBank+auto.reduce((sum,x)=>sum+x.futureValue,0) : null;
  const fixed=existingFixedValue(session,n);
  if(fixed==null) return {available:false,reason:"請完成定期存款本金、年期及年息。"};
  bank+=fixed;
  const adjustedSaving=saving==null?null:saving+fixed;
  const base={available:true,bank,saving:adjustedSaving,complete,savingPlanValue:complete?auto.reduce((sum,x)=>sum+x.futureValue,0):null,rateKnown:rawRate != null && rawRate !== '',reason:complete?'':'部分已開始期數未有對應官方年份，沒有插值。'};
  if(strategyCode==='none') return base;
  const strategy=official?.strategies?.find(x=>x.strategy_code===strategyCode && Number(x.start_year)>0);
  if(!strategy) return {...base,incomeAvailable:false,incomeReason:'未有可用的官方領取安排。'};
  const start=Number(strategy.start_year), withdrawalRate=Number(strategy.withdraw_rate);
  if (!Number.isFinite(withdrawalRate) || withdrawalRate<=0)
    return {...base,incomeAvailable:false,incomeReason:'未有有效的官方領取比例。'};
  // Scheduled income uses the configured annual rate. An early policy year
  // can lack an account-value row while its scheduled income is still known.
  const sheet=official?.strategyMap?.[strategyCode] || strategy.sheet_name;
  const rows=official?.return_tables?.[sheet] || [];
  const lastYear=Math.max(0,...rows.map(r=>Number(r.policy_year)).filter(Number.isFinite));
  const incomeAvailable=started.every(p=>n-p.offset<start || n-p.offset<=lastYear);
  const annualUsable=started.reduce((sum,p)=>sum+(n-p.offset>=start ? p.annualContribution*5*withdrawalRate : 0),0);
  const cumulativeUsed=started.reduce((sum,p)=>sum+Math.max(0,n-p.offset-start+1)*p.annualContribution*5*withdrawalRate,0);
  const withdrawalYears=started.length ? Math.max(0,n-start+1) : 0;
  const income=started.map(p=>calculateOfficial({annualContribution:p.annualContribution,policyYear:n-p.offset,strategyCode:n-p.offset>=start ? strategyCode : 'none',official}));
  const known=income.filter(x=>x.available);
  const remainingValue=known.length===income.length ? known.reduce((sum,x)=>sum+x.remainingValue,0) : null;
  const knownSavingValue=savingBank+known.reduce((sum,x)=>sum+x.remainingValue,0);
  let withdrawalComparison=null;
  if (incomeAvailable) {
    let bankRemaining=deposit, bankShortfall=0;
    // Both paths use the same budget and the same scheduled year-end income.
    // A bank balance cannot become negative when it cannot fund a withdrawal.
    for (let t=1;t<=n;t++) {
      bankRemaining=bankRemaining*(1+rate)+annual;
      const scheduled=phases.reduce((sum,p)=>sum+(
        t>=p.offset+Number(strategy.start_year) && p.annualContribution!=null
          ? p.annualContribution*5*withdrawalRate : 0),0);
      const paid=Math.min(bankRemaining,scheduled);
      bankRemaining-=paid;
      bankShortfall+=scheduled-paid;
    }
    withdrawalComparison={savingPlanValue:remainingValue,bankRemaining:bankRemaining+fixed,savingRemaining:remainingValue==null ? null : savingBank+remainingValue+fixed,bankShortfall,knownSavingValue,missingPhases:income.length-known.length};
  }
  return {...base,withdrawalYears:incomeAvailable ? withdrawalYears : null,incomeAvailable,incomeReason:incomeAvailable ? '' : '所選年份超出官方領取資料範圍。',annualUsable:incomeAvailable ? annualUsable : null,cumulativeUsed:incomeAvailable ? cumulativeUsed : null,remainingValue,withdrawalComparison};
}

// Compare each five-year part at its independently selected local policy year.
// Shared cash is counted once at the latest selected age. These are snapshots
// at different ages, so the UI must identify the selected ages explicitly.
export function compareIndependent({session, official, selections}) {
  const phases=activeSavingPhases(session);
  const budget=normalizeMoneyValue(session.annualContribution);
  const deposit=normalizeMoneyValue(session.assumptions?.existingDeposit);
  const rawRate=session.assumptions?.cashRate;
  const rate=rawRate==null || rawRate==='' ? 0 : Number(rawRate)/100;
  if (budget==null || deposit==null || !Number.isFinite(rate) || rate<0 ||
      phases.some(p=>p.annualContribution==null || !Number.isInteger(selections[p.id]?.year) || selections[p.id].year<=0))
    return {available:false,reason:'請輸入每份金額及有效觀察年齡。'};
  const parts=phases.map(p=>{
    const {year,code}=selections[p.id];
    const strategy=code==='none' ? null : official?.strategies?.find(s=>s.strategy_code===code);
    const start=Number(strategy?.start_year), withdrawalRate=Number(strategy?.withdraw_rate);
    const valid=code==='none' || (start>0 && withdrawalRate>0);
    const active=valid && strategy && year>=start;
    const value=calculateOfficial({annualContribution:p.annualContribution,policyYear:year, strategyCode:active?code:'none',official});
    let bank=0;
    for(let t=1;t<=year;t++) bank=bank*(1+rate)+(t<=5?p.annualContribution:0);
    const income=active?p.annualContribution*5*withdrawalRate:0;
    const withdrawalYears=active ? year-start+1 : 0;
    const cumulative=income*withdrawalYears;
    return {...p,year,code,valid,bank,shortfall:0,income,cumulative,withdrawalYears,saving:value.available?value.remainingValue:null};
  });
  const horizon=Math.max(...parts.map(p=>p.offset+p.year));
  let shared=deposit;
  for(let t=1;t<=horizon;t++){
    const premium=phases.reduce((sum,p)=>sum+(t>p.offset && t<=p.offset+5?p.annualContribution:0),0);
    if(premium>budget) return {available:false,parts,reason:'部分份數保費高於每年儲蓄。'};
    shared=shared*(1+rate)+budget-premium;
  }
  const fixed=existingFixedValue(session,horizon);
  if(fixed==null) return {available:false,parts,reason:"請完成定期存款本金、年期及年息。"};
  shared+=fixed;
  const bank=shared+parts.reduce((sum,p)=>sum+p.bank,0);
  const saving=parts.every(p=>p.saving!=null)?shared+parts.reduce((sum,p)=>sum+p.saving,0):null;
  return {available:parts.every(p=>p.valid),parts,shared,bank,saving,
    annualUsable:parts.every(p=>p.valid)?parts.reduce((sum,p)=>sum+p.income,0):null,
    cumulativeUsed:parts.reduce((sum,p)=>sum+p.cumulative,0),
    bankShortfall:parts.reduce((sum,p)=>sum+p.shortfall,0)};
}

export function independentSelections(session, official, passive) {
  const points=phaseStrategyChoices(official).filter(p=>p.strategy_code!=='none');
  return Object.fromEntries(activeSavingPhases(session).map(p=>{
    const saved=session.partComparisons?.[p.id] || {};
    const preferred=(saved.code && saved.code!=='none' ? saved.code : null) || (p.id===1 && session.comparisonStrategy!=='none' ? session.comparisonStrategy : null) || points[0]?.strategy_code || 'none';
    const code=passive ? preferred : 'none';
    const start=points.find(x=>x.strategy_code===code)?.policyYear || 0;
    const years=supportedYears(official,code).filter(y=>y>=start).sort((a,b)=>a-b);
    const desired=Number(saved.year ?? Number(session.policyYear || 15)-p.offset);
    const year=years.includes(desired) ? desired : years.find(y=>y>=desired) ?? years.at(-1) ?? null;
    return [p.id,{code,year,years}];
  }));
}


// Customer summary uses a single policy-year clock for every card.
// Only exact official rows are shown, including each part's local policy year.
export function customerSummaryAvailableYears(session, official, codes = {}) {
  const phases=activeSavingPhases(session);
  return supportedYearsForSummary(official,'none').filter(year=>phases.every(p=>{
    const local=year-p.offset, code=codes[p.id] || 'none';
    const start=Number(official?.strategies?.find(s=>s.strategy_code===code)?.start_year)||0;
    return (code==='none' || start>0) && (local<=0 ||
      supportedYearsForSummary(official,code!=='none' && local>=start ? code : 'none').includes(local));
  })).sort((a,b)=>a-b);
}

// Milestones use the customer's attained age. Official tables can be sparse,
// so a selectable milestone does not imply that a plan value exists at that year.
export function customerSummaryPickerYears(session, official, codes = {}) {
  const age=session.currentAge == null || session.currentAge === '' ? null : Number(session.currentAge);
  const officialYears=supportedYearsForSummary(official,'none');
  if (!officialYears.length) return [];
  if (age==null || !Number.isFinite(age)) return customerSummaryAvailableYears(session,official,codes);
  const last=Math.max(...officialYears);
  const early=customerSummaryAvailableYears(session,official,codes).filter(year=>age+year<60);
  const milestones=[];
  for(let attained=Math.max(60,Math.ceil((age+1)/5)*5);attained<=age+last;attained+=5) {
    const year=attained-age;
    if(Number.isInteger(year)) milestones.push(year);
  }
  return [...new Set([...early,...milestones])].sort((a,b)=>a-b);
}

export function customerSummaryTimeline(session, official, codes = {}) {
  const candidates=customerSummaryPickerYears(session,official,codes);
  // Once confirmed, keep the customer's chosen clock when changing a part's mode.
  if (Array.isArray(session.summaryYears)) return [...new Set(session.summaryYears)]
    .filter(y=>candidates.includes(y)).sort((a,b)=>a-b).slice(0,4);
  if (!candidates.length) return [];
  const target=Number(session.policyYear)||15;
  const min=candidates[0], span=target-min;
  const anchors=span>=15 ? [target-15,target-10,target-5,target] : span>=3 ? [min,min+span/3,min+2*span/3,target] : [min,min+5,min+10,min+15];
  const chosen=[];
  for (const anchor of anchors) {
    const next=candidates.filter(y=>!chosen.includes(y)).sort((a,b)=>Math.abs(a-anchor)-Math.abs(b-anchor)||a-b)[0];
    if(next!=null) chosen.push(next);
  }
  return chosen.sort((a,b)=>a-b);
}

function supportedYearsForSummary(official, code) {
  return supportedYears(official,code).filter(y=>Number.isInteger(y)&&y>0);
}

export function customerSummarySnapshot(session, official, year, codes = {}) {
  if(!Number.isInteger(year) || year<=0) return {available:false,reason:'請選擇有效年份。'};
  const started=activeSavingPhases(session).filter(p=>year>p.offset);
  const activeIds=new Set(started.map(p=>p.id));
  const current={...session,savingPhases:(session.savingPhases||[]).filter(p=>activeIds.has(p.id))};
  const selections=Object.fromEntries(started.map(p=>[p.id,{year:year-p.offset,code:codes[p.id]||'none'}]));
  return compareIndependent({session:current,official,selections});
}

export function customerSummaryCodes(session, official) {
  const passive=(session.comparisonStrategy||'none')!=='none';
  const defaults=independentSelections(session,official,passive);
  const allowed=new Set(['none',...(official?.strategies||[]).filter(s=>Number(s.start_year)>0).map(s=>s.strategy_code)]);
  return Object.fromEntries(activeSavingPhases(session).map(p=>{
    const code=session.summaryCodes?.[p.id] ?? defaults[p.id]?.code ?? 'none';
    return [p.id,allowed.has(code) ? code : 'none'];
  }));
}

export function customerSummarySelectedYear(session, years) {
  if(!years.length) return null;
  const preferred=Number(session.summaryYear ?? session.policyYear);
  return [...years].sort((a,b)=>Math.abs(a-preferred)-Math.abs(b-preferred)||a-b)[0];
}
