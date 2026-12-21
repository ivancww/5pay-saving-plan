import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createState, activateSavingPhase } from '../src/state.js';
import { render, savingComparisonPosterOutcome } from '../src/views.js';
import { JOURNEY_EDITOR_PAGES } from '../src/admin.js';

const official = {
  flow: [], page_content: [],
  strategies: [{strategy_code:'withdraw7_from8',start_year:8,withdraw_rate:0.07,sheet_name:'take'}],
  strategyMap: {none:'auto',withdraw7_from8:'take'},
  return_tables: {
    auto:[10,15,20].map(policy_year=>({policy_year,multiplier:2})),
    take:[10,15,20].map(policy_year=>({policy_year,multiplier:1.5,withdrawal_rate:0.07}))
  }
};
function make() {
  const state=createState({currentAge:40});
  Object.assign(state.session,{annualContribution:10000,targetCapital:250000,targetMonthly:5000,
    policyYear:20,selectedTools:['cash','fixed_deposit','market'],assumptions:{existingDeposit:100000,fixedDeposits:[{principal:0,termYears:1,annualRate:0}]}});
  return state;
}
function page(state,id) {
  state.pageId=id;
  const app={innerHTML:''}; render(app,state,official); return app.innerHTML;
}
test('first explanation stays single and phases are added on page 12',()=>{
  const state=make();
  activateSavingPhase(state.session); activateSavingPhase(state.session);
  const intro=page(state,'P7');
  assert.match(intro,/了解具體運作/);
  assert.equal((intro.match(/data-saving-phase=/g)||[]).length,1);
  assert.doesNotMatch(intro,/v150-strategy/);
  const phases=page(state,'P5');
  assert.equal((phases.match(/data-saving-phase=/g)||[]).length,3);
  assert.match(phases,/data-journey-step="12"/);
  assert.doesNotMatch(phases,/compact-strategies/);
});
test('goal comparison and cumulative results use the appropriate phases',()=>{
  const state=make();
  activateSavingPhase(state.session); activateSavingPhase(state.session);
  const goal=page(state,'P6');
  assert.match(goal,/data-journey-step="10"/);
  assert.match(goal,/comparison-bank/); assert.match(goal,/comparison-saving/);
  assert.match(goal,/兩個安排相差/); assert.doesNotMatch(goal,/phase-summary-grid/);
  const total=page(state,'P12');
  assert.match(total,/data-journey-step="13"/);
  assert.equal((total.match(/class="part-comparison"/g)||[]).length,3);
  assert.doesNotMatch(total,/5 年總投入/);
  state.session.comparisonStrategy='withdraw7_from8';
  const income=page(state,'P12');
  assert.match(income,/各份 Saving Plan · 每月收入等值/);
  assert.match(income,/data-comparison-panel="income" open/); assert.match(income,/銀行＋Saving Plan/);
  assert.equal((income.match(/data-action="part-strategy"/g)||[]).length,3);
});
test('resource disclosure and navigation stay within the approved sequence',()=>{
  const state=make();
  assert.doesNotMatch(page(state,'P3'),/unified-optional/);
  const resources=page(state,'P4');
  assert.doesNotMatch(resources,/data-optional="comparison-fixed"/);
  assert.doesNotMatch(resources,/data-optional="comparison-market"/);
  assert.doesNotMatch(resources,/不同工具，各有作用，互補所長/);
  state.history=['P3']; assert.match(page(state,'P4'),/class="actions journey-actions"><button[^>]+data-action="back"/);
  assert.deepEqual(JOURNEY_EDITOR_PAGES.slice(-5).map(x=>x[0]),['P7','P6','P11','P5','P12']);
  const csv=readFileSync('docs/v1170/journey.csv','utf8');
  assert.match(csv,/page12,13,P12/);
});
test('customer summary reflects the selected comparison and observation year',()=>{
  const state=make();
  activateSavingPhase(state.session); activateSavingPhase(state.session);
  state.session.comparisonStrategy='withdraw7_from8';
  state.customerView=true;
  const app={innerHTML:''};render(app,state,official);
  assert.match(app.innerHTML,/第 20 年/);
  assert.match(app.innerHTML,/第 8 年開始領取/);
  assert.match(app.innerHTML,/每年可領取/);
  assert.match(app.innerHTML,/HK\$ 10,500/);
  assert.doesNotMatch(app.innerHTML,/各期目前選擇合計/);
  state.session.comparisonStrategy='none';render(app,state,official);
  assert.match(app.innerHTML,/自動滾存/);
  assert.doesNotMatch(app.innerHTML,/第 8 年開始領取/);
  assert.doesNotMatch(app.innerHTML,/poster-pdf|目標的可能性/);
  assert.match(app.innerHTML,/客人現有安排/);
  assert.match(app.innerHTML,/兩個安排相差/);
});

test('shared image outcome matches the selected comparison',()=>{
  const state=make();
  activateSavingPhase(state.session); activateSavingPhase(state.session);
  state.session.comparisonStrategy='withdraw7_from8';
  const html=savingComparisonPosterOutcome(state,official);
  assert.match(html,/每年可領取/);
  assert.match(html,/HK\$ 10,500/);
  assert.match(html.replace(/<[^>]*>/g, ''),/銀行＋Saving Plan/);
});

test('customer summary shares exact observation years across bank and each part',async()=>{
  const {customerSummaryTimeline,customerSummarySnapshot,customerSummaryCodes,customerSummarySelectedYear}=await import('../src/v150-comparison.js');
  const state=make();activateSavingPhase(state.session);activateSavingPhase(state.session);
  const years=customerSummaryTimeline(state.session,official,customerSummaryCodes(state.session,official));
  assert.ok(years.length>=1 && years.length<=4);
  const snap=customerSummarySnapshot(state.session,official,20,{1:'none',2:'none',3:'none'});
  assert.equal(snap.parts.length,3);
  assert.equal(customerSummarySelectedYear(state.session,years),20);
  state.customerView=true;const app={innerHTML:''};render(app,state,official);
  assert.match(app.innerHTML,/summary-bank-card/);
  assert.equal((app.innerHTML.match(/summary-contribution-card/g)||[]).length,3);
  assert.match(app.innerHTML,/40 歲至 45 歲/);
  assert.match(app.innerHTML,/data-action="summary-mode"/);
  assert.match(app.innerHTML,/data-action="summary-year"/);
});
test('summary preserves unstarted parts and uses no invented official values',async()=>{
  const {customerSummarySnapshot}=await import('../src/v150-comparison.js');
  const state=make();activateSavingPhase(state.session);activateSavingPhase(state.session);
  const snap=customerSummarySnapshot(state.session,official,10,{1:'none',2:'none',3:'none'});
  assert.equal(snap.parts.length,2);
  assert.equal(customerSummarySnapshot(state.session,official,11,{1:'none'}).saving,null);
});

test('passive summary includes accumulated receipts in the goal total',async()=>{
  const {customerSummarySnapshot}=await import('../src/v150-comparison.js');
  const state=make();activateSavingPhase(state.session);
  state.session.comparisonStrategy='withdraw7_from8';
  const snap=customerSummarySnapshot(state.session,official,20,{1:'withdraw7_from8',2:'withdraw7_from8'});
  const total=snap.saving+snap.cumulativeUsed;
  state.customerView=true;const app={innerHTML:''};render(app,state,official);
  assert.ok(app.innerHTML.includes('<p>HK$ '+Math.round(total).toLocaleString('en-US')+'</p>'));
  assert.match(app.innerHTML,/累積已領取/);
});

test('PNG summary preserves selected return mode and withdrawal start', async () => {
  const { posterCardContent } = await import('../src/pdf.js');
  const card = {
    querySelector: () => ({textContent:'第一份'}),
    querySelectorAll: selector => selector === 'p'
      ? [{textContent:'戶口價值 HK$ 100'}]
      : [{textContent:'被動收入'},{textContent:'第 8 年開始領取'}]
  };
  assert.deepEqual(posterCardContent(card), {
    title:'第一份', body:['被動收入','第 8 年開始領取','戶口價值 HK$ 100']
  });
});

test('appreciation and final comparison have the requested actions',()=>{
  const state=make();
  const goal=page(state,'P6'), appreciation=page(state,'P11'), final=page(state,'P12');
  assert.doesNotMatch(goal,/data-action="customer-view"/);
  assert.match(appreciation,/Saving Plan 複息戶口/);
  assert.match(appreciation,/data-action="next"/);
  assert.match(final,/data-action="customer-view"/);
});
test('cumulative table uses exact official years and includes received income',()=>{
  const state=make(); state.session.comparisonStrategy='withdraw7_from8';
  const html=page(state,'P6');
  assert.match(html,/<table class="return-table">/);
  assert.match(html,/累積供款/); assert.match(html,/累積已領取/);
  assert.match(html,/第 10 年/); assert.match(html,/第 15 年/); assert.match(html,/第 20 年/);
  assert.doesNotMatch(html,/<th scope="row">[^<]*第 11 年/);
});
test('customer picker limits the chosen timeline and preserves it across modes',async()=>{
  const {customerSummaryTimeline}=await import('../src/v150-comparison.js');
  const state=make(); state.summaryPicker={years:[10,20]};
  const app={innerHTML:''}; render(app,state,official);
  assert.match(app.innerHTML,/選擇客戶頁時間點/);
  assert.match(app.innerHTML,/confirm-summary-picker/);
  state.summaryPicker=null; state.session.summaryYears=[10,20];
  assert.deepEqual(customerSummaryTimeline(state.session,official,{1:'none'}),[10,20]);
  assert.deepEqual(customerSummaryTimeline(state.session,official,{1:'withdraw7_from8'}),[10,20]);
});

test('customer cards follow the full-width planning order and compare amounts',()=>{
  const state=make();activateSavingPhase(state.session);state.customerView=true;
  const app={innerHTML:''};render(app,state,official);
  const h=app.innerHTML;
  const positions=['客人現有安排','summary-bank-card','summary-contribution-card','summary-withdrawal-card'].map(x=>h.indexOf(x));
  assert.ok(positions.every((x,i)=>x>=0 && (!i || x>positions[i-1])));
  assert.equal((h.match(/summary-bank-card/g)||[]).length,1);
  assert.match(h,/summary-bank-difference/);
  state.session.comparisonStrategy='withdraw7_from8';
  state.customerView=false;
  const detail=page(state,'P6').split('data-return-details="income"')[1].split('</details>')[0];
  assert.doesNotMatch(detail,/每月等值/);assert.match(detail,/每年可領取/);
});

test('customer picker uses age milestones from 60, retaining exact official years', async()=>{
  const {customerSummaryPickerYears}=await import('../src/v150-comparison.js');
  const state=make();
  const dense={...official,return_tables:{...official.return_tables,auto:Array.from({length:40},(_,i)=>({policy_year:i+1,multiplier:2}))}};
  assert.deepEqual(customerSummaryPickerYears({...state.session,currentAge:37},dense).filter(y=>37+y>=58 && 37+y<=71).map(y=>37+y),[58,59,60,65,70]);
  assert.deepEqual(customerSummaryPickerYears({...state.session,currentAge:62},dense).slice(0,3).map(y=>62+y),[65,70,75]);
});
