import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createState} from '../src/state.js';
import {render} from '../src/views.js';
const official=JSON.parse(readFileSync(new URL('../real-sheet-fixture.json',import.meta.url)));
test('final comparison uses stacked goal bars and shows the difference',()=>{
 const state=createState();
 Object.assign(state.session,{scenario:'unified',currentAge:37,annualContribution:60000,targetCapital:5000000,comparisonStrategy:'none',
   savingPhases:[{id:1,annualContribution:60000}],partComparisons:{1:{code:'none',year:15}},
   assumptions:{existingDeposit:100000,cashRate:0.5},selectedTools:['cash']});
 state.pageId='P12';const app={innerHTML:''};render(app,state,official);
 assert.match(app.innerHTML,/outcome-grid v150-target-bars/);
 assert.match(app.innerHTML,/兩個安排相差/);
 assert.match(app.innerHTML,/account-legend/);
});
