import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createState, activateSavingPhase } from '../src/state.js';
import { render } from '../src/views.js';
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
    policyYear:20,selectedTools:['cash','fixed_deposit','market'],assumptions:{existingDeposit:100000}});
  return state;
}
function page(state,id) {
  state.pageId=id;
  const app={innerHTML:''}; render(app,state,official); return app.innerHTML;
}
test('first explanation stays single and phases are added on page 11',()=>{
  const state=make();
  activateSavingPhase(state.session); activateSavingPhase(state.session);
  const intro=page(state,'P7');
  assert.match(intro,/了解具體運作/);
  assert.equal((intro.match(/data-saving-phase=/g)||[]).length,1);
  assert.doesNotMatch(intro,/v150-strategy/);
  const phases=page(state,'P5');
  assert.equal((phases.match(/data-saving-phase=/g)||[]).length,3);
  assert.match(phases,/data-journey-step="11"/);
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
  assert.match(total,/data-journey-step="12"/);
  assert.equal((total.match(/5 年總投入/g)||[]).length,3);
  state.session.comparisonStrategy='withdraw7_from8';
  const income=page(state,'P12');
  assert.match(income,/每年可領取/); assert.match(income,/累積已領取/);
  assert.match(income,/每月等值/); assert.match(income,/當時戶口價值/);
});
test('resource disclosure and navigation stay within the approved sequence',()=>{
  const state=make();
  assert.doesNotMatch(page(state,'P3'),/unified-optional/);
  const resources=page(state,'P4');
  assert.match(resources,/data-optional="comparison-fixed"/);
  assert.match(resources,/data-optional="comparison-market"/);
  assert.doesNotMatch(resources,/不同工具，各有作用，互補所長/);
  state.history=['P3']; assert.match(page(state,'P4'),/class="card-back"/);
  assert.deepEqual(JOURNEY_EDITOR_PAGES.slice(-4).map(x=>x[0]),['P7','P6','P5','P12']);
  const csv=readFileSync('docs/v1170/journey.csv','utf8');
  assert.match(csv,/page12,12,P12/);
});
