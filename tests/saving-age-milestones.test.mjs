import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {customerSummaryPickerYears,customerSummaryTimeline,customerSummarySnapshot} from '../src/v150-comparison.js';
const official=JSON.parse(readFileSync(new URL('../real-sheet-fixture.json',import.meta.url)));
const session={currentAge:37,policyYear:23,annualContribution:10000,assumptions:{existingDeposit:100000,cashRate:0},selectedTools:['cash']};
test('picker offers exact official years with unrounded ages',()=>{
 const years=customerSummaryPickerYears(session,official);
 assert.deepEqual(years.filter(y=>37+y>=60).slice(0,5).map(y=>37+y),[60,61,62,67,72]);
 assert.ok(!years.includes(28));
 assert.deepEqual(customerSummaryTimeline({...session,summaryYears:[23,28,30]},official),[23,30]);
 assert.equal(customerSummarySnapshot(session,official,28).saving,null);
 assert.ok(Number.isFinite(customerSummarySnapshot(session,official,30).saving));
});
test('all started phases must have official rows at the same observation time',()=>{
 const multi={...session,savingPhases:[{id:1,annualContribution:10000},{id:2,annualContribution:10000}]};
 const years=customerSummaryPickerYears(multi,official);
 assert.ok(years.includes(30));
 assert.ok(!years.includes(28));
 assert.ok(Number.isFinite(customerSummarySnapshot(multi,official,30).saving));
});
