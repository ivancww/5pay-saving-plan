import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareAtYear } from '../src/v150-comparison.js';
const official={strategyMap:{none:'auto',take:'take'},strategies:[{strategy_code:'take',start_year:8,withdraw_rate:.07,sheet_name:'take'}],return_tables:{auto:[{policy_year:10,multiplier:2},{policy_year:15,multiplier:3}],take:[{policy_year:10,multiplier:1.5,withdrawal_rate:.07},{policy_year:15,multiplier:2,withdrawal_rate:.07}]}};
const base={annualContribution:10000,assumptions:{existingDeposit:100000},savingPhases:[{id:1}]};
test('same contributions and exact official result for bank and saving',()=>{const r=compareAtYear({session:base,year:10,official});assert.equal(r.bank,200000);assert.equal(r.saving,250000);assert.equal(r.rateKnown,false);});
test('missing inputs and absent official rows stay unknown',()=>{assert.equal(compareAtYear({session:{...base,assumptions:{}},year:10,official}).available,false);const r=compareAtYear({session:base,year:11,official});assert.equal(r.bank,210000);assert.equal(r.saving,null);});
test('multi-phase uses the same annual budget without double counting',()=>{const session={...base,savingPhases:[{id:1},{id:2}]};const r=compareAtYear({session,year:15,official,strategyCode:'take'});assert.equal(r.bank,250000);assert.equal(r.saving,400000);assert.ok(Math.abs(r.annualUsable-7000)<1e-8);assert.ok(Math.abs(r.cumulativeUsed-38500)<1e-8);assert.equal(r.remainingValue,175000);});
test('unfunded premiums cannot be silently assumed',()=>{const session={...base,savingPhases:[{id:1,annualContribution:20000}]};assert.equal(compareAtYear({session,year:10,official}).available,false);});

test('official scheduled income remains available when a later part has no early value row', async()=>{
  const {readFileSync}=await import('node:fs');
  const {normalize}=await import('../src/data.js');
  const evidence=JSON.parse(readFileSync('research/evidence/official-return-audit-2026-10-01.json','utf8'));
  const official=normalize({data:evidence});
  const session={annualContribution:50000,assumptions:{existingDeposit:200000,cashRate:0},savingPhases:[{id:1},{id:2},{id:3}]};
  const r=compareAtYear({session,year:15,official,strategyCode:'withdraw7_from8'});
  assert.equal(r.incomeAvailable,true);
  assert.equal(r.annualUsable,35000);
  assert.equal(r.withdrawalComparison.missingPhases,1);
  assert.equal(r.withdrawalComparison.savingRemaining,null);
  assert.ok(r.withdrawalComparison.bankRemaining>0);
  assert.ok(r.withdrawalComparison.knownSavingValue>0);
});

test('no withdrawal comparison beyond the official strategy horizon',()=>{
  const r=compareAtYear({session:base,year:20,official,strategyCode:'take'});
  assert.equal(r.incomeAvailable,false);
  assert.equal(r.annualUsable,null);
  assert.equal(r.withdrawalComparison,null);
});

test('independent parts use separate start and observation years and count shared cash once',async()=>{
  const {compareIndependent,independentSelections}=await import('../src/v150-comparison.js');
  const {normalize}=await import('../src/data.js');
  const {readFileSync}=await import('node:fs');
  const evidence=JSON.parse(readFileSync('research/evidence/official-return-audit-2026-10-01.json','utf8'));
  const o=normalize({data:evidence});
  const session={...base,savingPhases:[{id:1},{id:2}],comparisonStrategy:'withdraw12_from15',
    partComparisons:{1:{code:'withdraw12_from15',year:20},2:{code:'withdraw18_from20',year:25}}};
  const choices=independentSelections(session,o,true);
  assert.equal(choices[1].year,20);assert.equal(choices[2].year,25);
  const r=compareIndependent({session,official:o,selections:choices});
  assert.equal(r.available,true);
  assert.equal(r.annualUsable,15000);
  assert.equal(r.parts[0].income,6000);assert.equal(r.parts[1].income,9000);
  assert.ok(r.bank>0 && r.saving>0);
  assert.equal(r.bank,r.shared+r.parts.reduce((sum,p)=>sum+p.bank,0));
  const auto=independentSelections({...session,partComparisons:{1:{code:'none',year:20}}},o,true);
  assert.notEqual(auto[1].code,'none');
});
