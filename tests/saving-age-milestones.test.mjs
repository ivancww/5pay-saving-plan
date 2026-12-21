import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {customerSummaryPickerYears,customerSummaryTimeline,customerSummarySnapshot} from '../src/v150-comparison.js';
const official=JSON.parse(readFileSync(new URL('../real-sheet-fixture.json',import.meta.url)));
const session={currentAge:37,policyYear:23,annualContribution:10000,assumptions:{existingDeposit:100000,cashRate:0},selectedTools:['cash']};
test('sparse official data retains attained-age multiples from 60 onward',()=>{
 const years=customerSummaryPickerYears(session,official);
 assert.deepEqual(years.filter(y=>37+y>=60).slice(0,5).map(y=>37+y),[60,65,70,75,80]);
 assert.ok(years.every(y=>37+y<60 || (37+y)%5===0));
 assert.deepEqual(customerSummaryTimeline({...session,summaryYears:[23,28,33]},official),[23,28,33]);
 const missing=customerSummarySnapshot(session,official,28);
 assert.equal(missing.saving,null);
 assert.ok(Number.isFinite(missing.bank));
 const exact=customerSummarySnapshot(session,official,23);
 assert.ok(Number.isFinite(exact.saving));
});
test('milestones remain selectable with multiple phases and never invent missing values',()=>{
 const multi={...session,savingPhases:[{id:1,annualContribution:10000},{id:2,annualContribution:10000}]};
 assert.ok(customerSummaryPickerYears(multi,official).includes(28));
 assert.equal(customerSummarySnapshot(multi,official,28).saving,null);
});
