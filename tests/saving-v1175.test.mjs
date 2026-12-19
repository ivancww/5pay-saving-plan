import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existingFixedValue,compareAtYear,compareIndependent} from '../src/v150-comparison.js';
import {render} from '../src/views.js';
import {createState} from '../src/state.js';
const session={annualContribution:10000,targetCapital:250000,currentAge:40,targetAge:50,policyYear:10,inflationRate:2,selectedTools:['cash','fixed_deposit','market'],assumptions:{existingDeposit:100000,cashRate:0,fixedDeposits:[{principal:50000,termYears:2,annualRate:3}]}};
const official={strategyMap:{none:'auto'},return_tables:{auto:[{policy_year:10,multiplier:2}]}};
test('existing fixed deposits stop earning at maturity and are included on both sides',()=>{
 const fixed=50000*1.03**2;
 assert.equal(existingFixedValue(session,10),fixed);
 const a=compareAtYear({session,year:10,official});
 const b=compareAtYear({session:{...session,selectedTools:['cash']},year:10,official});
 assert.ok(Math.abs(a.bank-b.bank-fixed)<1e-7);
 assert.ok(Math.abs(a.saving-b.saving-fixed)<1e-7);
 const c=compareIndependent({session,official,selections:{1:{year:10,code:'none'}}});
 assert.ok(Math.abs(c.bank-a.bank)<1e-7);
 assert.equal(existingFixedValue({...session,assumptions:{}},10),null);
});
test('inflation fields and purchasing power panels are absent even with saved rates',()=>{
 const s=createState();Object.assign(s.session,session,{scenario:'unified'});const app={innerHTML:''};
 for(const page of ['P3','P6','P12']) {s.pageId=page;render(app,s,official);assert.doesNotMatch(app.innerHTML,/inflationRate|data-real-value|data-comparison-panel="inflation"|通脹後購買力/);}
});
test('tools and maturity appear on page seven and not page eight',()=>{
 const s=createState();Object.assign(s.session,session);const app={innerHTML:''};
 s.pageId='P3';render(app,s,official);assert.match(app.innerHTML,/到期後再決定/);assert.match(app.innerHTML,/data-holding-field/);
 s.pageId='P4';render(app,s,official);assert.doesNotMatch(app.innerHTML,/data-holding-field|到期後再決定/);
});

test('comparison omits duplicate fixed deposit notes but retains its bar legend',()=>{
 const s=createState();Object.assign(s.session,session,{scenario:'unified'});s.pageId='P6';const app={innerHTML:''};
 render(app,s,official);
 assert.match(app.innerHTML,/現有定期/);
 assert.doesNotMatch(app.innerHTML,/已計入現有定期|兩個安排均計入現有定期/);
});

test('closing uses stated goals and premiums without projected benefits',()=>{
 const s=createState();Object.assign(s.session,session,{scenario:'unified',lifestyles:['enjoy'],targetAge:50});s.pageId='CLOSING';const app={innerHTML:''};render(app,s,official);
 assert.match(app.innerHTML,/你認為呢？/);assert.match(app.innerHTML,/查看方案/);assert.match(app.innerHTML,/合計供款/);
 assert.doesNotMatch(app.innerHTML,/非保證|通脹|data-comparison-panel|inflationRate/);
});

test('closing reads official journey copy',()=>{
 const state=createState();state.pageId='CLOSING';
 const journey=[{record_id:'page13',page_id:'CLOSING',subject:'測試標題',enabled:true},{record_id:'closing-question',content:'測試引導',enabled:true},{record_id:'closing-action',subject:'測試方案',enabled:true}];
 const app={innerHTML:''};render(app,state,{...official,journey});
 assert.match(app.innerHTML,/測試標題/);assert.match(app.innerHTML,/測試引導/);assert.match(app.innerHTML,/測試方案/);
});
