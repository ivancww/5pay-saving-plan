import { activeSavingPhases, calculateOfficial } from './calculation.js';
import { normalizeMoneyValue } from './money.js';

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
  const base={available:true,bank,saving,complete,rateKnown:rawRate != null && rawRate !== '',reason:complete?'':'部分已開始期數未有對應官方年份，沒有插值。'};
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
  const income=started.map(p=>calculateOfficial({annualContribution:p.annualContribution,policyYear:n-p.offset,strategyCode:n-p.offset>=start ? strategyCode : 'none',official}));
  const known=income.filter(x=>x.available);
  const remainingValue=known.length===income.length ? known.reduce((sum,x)=>sum+x.remainingValue,0) : null;
  const knownSavingValue=savingBank+known.reduce((sum,x)=>sum+x.remainingValue,0);
  let withdrawalComparison=null;
  if (Number.isFinite(withdrawalRate) && withdrawalRate>0 && Number(strategy.start_year)>0) {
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
    withdrawalComparison={bankRemaining,savingRemaining:remainingValue==null ? null : savingBank+remainingValue,bankShortfall,knownSavingValue,missingPhases:income.length-known.length};
  }
  return {...base,incomeAvailable,incomeReason:incomeAvailable ? '' : '所選年份超出官方領取資料範圍。',annualUsable:incomeAvailable ? annualUsable : null,cumulativeUsed:incomeAvailable ? cumulativeUsed : null,remainingValue,withdrawalComparison};
}
