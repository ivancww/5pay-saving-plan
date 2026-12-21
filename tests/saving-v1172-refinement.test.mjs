import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createState, activateSavingPhase } from '../src/state.js';
import { render, savingComparisonPosterOutcome, targetAgeOutcome } from '../src/views.js';
import { compareAtYear } from '../src/v150-comparison.js';

const code='withdraw7_from8';
const rows=(multiplier,withdrawal_rate=0)=>[5,8,10,15,20].map(policy_year=>({policy_year,multiplier,withdrawal_rate}));
const official={flow:[],journey:[],page_content:[],strategies:[{strategy_code:code,start_year:8,withdraw_rate:.07,sheet_name:'take'}],
  strategyMap:{none:'auto',[code]:'take'},return_tables:{auto:rows(2),take:rows(1.5,.07)}};
function state() {
  const s=createState({currentAge:40});
  Object.assign(s.session,{targetAge:50,targetCapital:225000,targetMonthly:1000,annualContribution:10000,policyYear:10,
    assumptions:{existingDeposit:100000,cashRate:0},lifestyles:['enjoy','work'],selectedTools:['cash']});
  s.history=['P3']; return s;
}
function page(s,id) {s.pageId=id;const app={innerHTML:''};render(app,s,official);return app.innerHTML;}

test('navigation and large photographs follow the journey layout',()=>{
  const s=state(), h=page(s,'P2');
  assert.match(h,/class="bridge-summary"/);
  assert.equal((h.match(/<figure><img/g)||[]).length,2);
  assert.match(h,/class="actions journey-actions"><button[^>]+data-action="back"[\s\S]*?data-action="continue-unified-purpose"/);
  assert.match(readFileSync('index.html','utf8'),/brand-mark">S<\/span>/);
  assert.doesNotMatch(readFileSync('index.html','utf8'),/header-menu|更多/);
  const css=readFileSync('styles.css','utf8');
  assert.match(css,/\.bridge-images img,[\s\S]*?height:auto;aspect-ratio:4\/3/);
  assert.match(css,/\.goal-bar-surplus\{background:#[0-9a-f]+\}/);
});

test('bank goal and compound account difference use the requested wording',()=>{
  const s=state();
  assert.match(targetAgeOutcome(s.session,official,{}, {compact:true}),/50 歲期望效果/);
  assert.match(page(s,'P4'),/加入複利戶口後，較只放銀行多/);
  const auto=page(s,'P6');
  assert.match(auto,/超出期望/);
  assert.doesNotMatch(auto,/超出預期|每月收入等值與期望/);
  assert.match(auto,/data-value="auto" aria-pressed="true"/);
});

test('each additional part shows its age range in vertical order',()=>{
  const s=state();activateSavingPhase(s.session);activateSavingPhase(s.session);
  const h=page(s,'P5');
  for (const text of ['第一份','第二份','第三份','由 40 歲至 45 歲','由 45 歲至 50 歲','由 50 歲至 55 歲']) assert.ok(h.includes(text),text);
  assert.match(readFileSync('styles.css','utf8'),/data-journey-step="11"\] \.phase-journey\{grid-template-columns:minmax\(0,1fr\)\}/);
});

test('withdrawal comparison uses equal budgets and subtracts bank income once',()=>{
  const s=state(), r=compareAtYear({session:s.session,year:10,official,strategyCode:code});
  assert.equal(r.bank,200000);
  assert.ok(Math.abs(r.annualUsable-3500)<1e-8);
  assert.ok(Math.abs(r.cumulativeUsed-10500)<1e-8);
  assert.ok(Math.abs(r.withdrawalComparison.bankRemaining-189500)<1e-8);
  assert.equal(r.withdrawalComparison.savingRemaining,225000);
  assert.equal(r.withdrawalComparison.bankShortfall,0);
  activateSavingPhase(s.session);
  const multi=compareAtYear({session:s.session,year:15,official,strategyCode:code});
  assert.ok(Math.abs(multi.annualUsable-7000)<1e-8);
  assert.ok(Math.abs(multi.withdrawalComparison.bankRemaining-211500)<1e-8);
  assert.equal(multi.withdrawalComparison.savingRemaining,300000);
});

test('passive mode has income and post-withdrawal account comparisons, including unknown rows',()=>{
  const s=state();s.session.comparisonStrategy=code;
  const h=page(s,'P6');
  for(const text of ['Saving Plan · 每月收入等值','銀行未提取收入','HK$ 200,000','HK$ 225,000','+HK$ 25,000','累積領取 3 年']) assert.ok(h.includes(text),text);
  assert.match(h,/data-value="income" aria-pressed="true"/);
  assert.match(h,/開始領取年齡/);
  assert.match(savingComparisonPosterOutcome(s,official),/被動收入合計/);
  assert.doesNotMatch(savingComparisonPosterOutcome(s,official),/領取後/);
  s.session.policyYear=11;
  const unknown=compareAtYear({session:s.session,year:11,official,strategyCode:code});
  assert.equal(unknown.incomeAvailable,true);
  assert.equal(unknown.withdrawalComparison.savingRemaining,null);
  assert.equal(unknown.withdrawalComparison.missingPhases,1);
});

test('exclusive panels show policy income and unwithdrawn bank without inflation',()=>{
  const s=state();s.session.comparisonStrategy=code;s.session.inflationRate=2;
  const h=page(s,'P6');
  assert.match(h,/data-comparison-panel="income" open/);
  assert.match(h,/data-comparison-panel="goal" >/);
  assert.doesNotMatch(h,/data-comparison-panel="inflation"/);
  assert.match(h,/累積領取 3 年，共 HK\$ 10,500/);
  assert.match(h,/銀行未提取收入/);
  assert.match(h,/戶口價值＋累積已領取/);

});

test('independent bank baseline does not deduct policy withdrawals',async()=>{
  const {compareIndependent}=await import('../src/v150-comparison.js');
  const s=state();activateSavingPhase(s.session);
  const auto=compareIndependent({session:s.session,official,selections:{1:{year:10,code:'none'},2:{year:10,code:'none'}}});
  const income=compareIndependent({session:s.session,official,selections:{1:{year:10,code},2:{year:10,code}}});
  assert.equal(income.bank,auto.bank);
  assert.equal(income.parts[0].withdrawalYears,3);
  assert.equal(income.parts[1].withdrawalYears,3);
  assert.ok(income.saving<auto.saving);
});

test('return details follow auto and passive selections on both comparison pages',()=>{
  const s=state();
  for(const id of ['P6','P12']){
    s.session.comparisonStrategy='none';
    let h=page(s,id);
    assert.match(h,/data-return-details="auto"/);
    assert.match(h,/累積供款/);assert.match(h,/當時戶口價值/);assert.match(h,/累積增長/);
    s.session.comparisonStrategy=code;
    h=page(s,id);
    assert.match(h,/data-return-details="income"/);
    assert.match(h,/開始領取/);assert.match(h,/每年可領取/);assert.doesNotMatch(h.split('data-return-details="income"')[1].split('</details>')[0],/每月等值/);assert.match(h,/累積已領取/);
    assert.doesNotMatch(h,/data-return-details="auto"/);
  }
});
test('return details follow independently selected years and never invent missing values',()=>{
  const s=state();activateSavingPhase(s.session);
  s.session.comparisonStrategy=code;s.session.partComparisons={1:{code,year:10},2:{code,year:15}};
  const h=page(s,'P12');
  assert.match(h,/data-return-details="income"/);
  const detail=h.slice(h.indexOf('data-return-details="income"')).split('</details>')[0];
  assert.match(detail,/第一份/);assert.match(detail,/第二份/);assert.match(detail,/第 10 年/);assert.match(detail,/第 15 年/);
});

test('comparison cards emphasize the Saving Plan name in headings and legends',()=>{
  const s=state();
  for(const mode of ['none',code]){
    s.session.comparisonStrategy=mode;
    for(const id of ['P6','P12']){
      const h=page(s,id);
      assert.match(h,/<h3>銀行＋<strong class="saving-plan-name">Saving Plan<\/strong><\/h3>/);
      assert.match(h,/<strong class="saving-plan-name">Saving Plan<\/strong> HK\$/);
    }
  }
  assert.match(readFileSync('styles.css','utf8'),/\.saving-plan-name\{font-weight:800/);
});
