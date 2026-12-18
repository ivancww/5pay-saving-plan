import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createState } from '../src/state.js';
import { lifestyleImages, render, targetAgeOutcome } from '../src/views.js';

const official = {
  flow: [], journey: [], page_content: [],
  strategyMap: {none:'auto'},
  return_tables: {auto:[{policy_year:10,multiplier:2}]}
};
function state() {
  const s=createState({currentAge:40});
  Object.assign(s.session,{annualContribution:10000,targetCapital:150000,targetAge:50,
    policyYear:10,selectedTools:['cash','fixed_deposit','market'],
    assumptions:{existingDeposit:100000}});
  return s;
}
function page(s,id) {
  s.pageId=id; const app={innerHTML:''}; render(app,s,official); return app.innerHTML;
}
test('all four lifestyle files have 1600 × 1200 WebP dimensions',()=>{
  const images=lifestyleImages(official);
  assert.deepEqual(Object.keys(images),['enjoy','work','family','future']);
  for (const path of Object.values(images)) {
    const b=readFileSync(path);
    assert.equal(b.toString('ascii',0,4),'RIFF');
    assert.equal(b.toString('ascii',8,12),'WEBP');
    assert.equal(b.toString('ascii',12,16),'VP8 ');
    assert.equal(b.readUInt16LE(26)&0x3fff,1600);
    assert.equal(b.readUInt16LE(28)&0x3fff,1200);
  }
});
test('compact age outcome shows only the labelled bank total',()=>{
  const html=targetAgeOutcome(state().session,official,{}, {compact:true});
  assert.match(html,/總額 HK\$ 200,000/);
  assert.equal((html.match(/class="outcome-card/g)||[]).length,1);
  assert.doesNotMatch(html,/加入儲蓄計劃|calculation-note|按輸入的銀行年息假設/);
});
test('comparison account labels and empty holdings stay concise',()=>{
  const html=page(state(),'P4');
  assert.match(html,/加入複利戶口/);assert.match(html,/銀行＋複利戶口/);
  assert.match(html,/data-optional="comparison-fixed"/);
  assert.match(html,/data-optional="comparison-market"/);
  assert.doesNotMatch(html,/暫未有完整定期資料|暫未輸入股票本金/);
});
test('goal bars show the surplus and target without the footer note',()=>{
  const html=page(state(),'P6');
  assert.match(html,/goal-bar-marker/);assert.match(html,/goal-bar-surplus/);
  assert.match(html,/超出預期 \+HK\$ 50,000/);
  assert.doesNotMatch(html,/兩個累積情境使用相同每年儲蓄及時間/);
  const s=state();s.session.targetCapital=300000;
  assert.match(page(s,'P6'),/距離預期相差/);
  assert.doesNotMatch(page(s,'P6'),/goal-bar-over"/);
  s.session.targetCapital=null;
  assert.doesNotMatch(page(s,'P6'),/goal-bar-marker/);
});
test('journey back control is aligned to the left',()=>{
  const s=state();s.history=['LIFESTYLE'];
  assert.match(page(s,'P4'),/class="card-back"/);
  assert.match(readFileSync('styles.css','utf8'),/\.card-back\{justify-content:flex-start\}/);
});
