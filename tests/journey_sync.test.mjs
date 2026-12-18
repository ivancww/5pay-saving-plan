import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState} from '../src/state.js';
import {render} from '../src/views.js';
const base={flow:[],page_content:[],current_methods:[],strategies:[],strategyMap:{none:'自動滾存'},return_tables:{'自動滾存':[{policy_year:10,multiplier:2}]}};
const row=(id,props={})=>({record_id:id,enabled:true,...props});
function draw(page, rows, session={}) {const state=createState();state.pageId=page;Object.assign(state.session,session);const app={innerHTML:''};render(app,state,{...base,journey:rows});return app.innerHTML;}
test('lifestyle ordering, allowed image, disabled card and safe image fallback',()=>{
 const rows=[row('card-work',{subject:'改自主',sort_order:1,image_ref:'./assets/lifestyle-future.webp'}),row('card-enjoy',{sort_order:9,enabled:false}),row('card-family',{sort_order:2,image_ref:'https://bad.invalid/pic'}),row('card-future',{sort_order:3})];
 const html=draw('LIFESTYLE',rows);assert.ok(html.indexOf('改自主')<html.indexOf('實現夢想'));assert.doesNotMatch(html,/data-value="enjoy"/);assert.match(html,/assets\/lifestyle-future.webp/);assert.doesNotMatch(html,/bad.invalid/);assert.match(html,/assets\/lifestyle-family.webp/);
});
test('selection conditions, sorting and disabled prompt/concern entries',()=>{
 const rows=[row('prompt-work',{condition:'選擇 enjoy',content:'工作問題',sort_order:9}),row('prompt-family',{condition:'全部',content:'共同問題',sort_order:1}),row('prompt-future',{enabled:false}),row('concern-cash',{condition:'選擇 market',subject:'銀行自訂',sort_order:2}),row('concern-market',{condition:'全部',subject:'市場自訂',sort_order:1}),row('concern-fixed_deposit',{enabled:false})];
 let h=draw('MINDSET',rows,{lifestyles:['enjoy','future']});assert.ok(h.indexOf('共同問題')<h.indexOf('工作問題'));assert.doesNotMatch(h,/v142-p02-future/);
 h=draw('CONCERNS',rows,{selectedTools:['market','fixed_deposit','cash']});assert.ok(h.indexOf('市場自訂')<h.indexOf('銀行自訂'));assert.doesNotMatch(h,/<strong>定期存款<\/strong>/);
 h=draw('CONCERNS',[row('concern-cash',{condition:'bad rule',subject:'安全預設'})],{selectedTools:['market']});assert.doesNotMatch(h,/安全預設/);
});
test('confidence cards sort and disabled cards disappear',()=>{const h=draw('P2',[row('confidence-confident',{enabled:false}),row('confidence-uncertain',{sort_order:1,subject:'優先'})]);assert.doesNotMatch(h,/data-value="confident"/);assert.match(h,/優先/);});
test('P09 comparison text config preserves numeric calculations and escapes markup',()=>{
 const rows=[row('p09-gap-short',{subject:'未達'}),row('p09-note-budget',{subject:'同樣預算；'}),row('p09-note-zero',{subject:'零息。'}),row('p09-note-saving',{subject:'含非保證。'}),row('p09-bank',{subject:'<銀行>'})];
 const h=draw('P6',rows,{currentAge:40,targetAge:50,annualContribution:10000,targetCapital:250000,assumptions:{existingDeposit:100000},policyYear:10});
 for(const text of ['未達','&lt;銀行&gt;','HK$ 200,000']) assert.ok(h.includes(text),text);
 for(const text of ['同樣預算','零息','含非保證']) assert.ok(!h.includes(text),text);
});

test('online refresh updates journey and offline fallback keeps the last successful data',async()=>{
 const {loadOfficialData}=await import('../src/data.js');const cache=new Map();const oldStorage=globalThis.localStorage,oldFetch=globalThis.fetch;
 globalThis.localStorage={getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value)};
 let title='第一版';let offline=false;
 globalThis.fetch=async url=>{if(offline)throw Error('offline');let action=new URL(url).searchParams.get('action');let data=action==='returns'?{}:action==='version'?{}:{flow:[],page_content:[],routing:[],current_methods:[],withdrawal_strategies:[],customer_view:[],journey:[row('page01',{page_id:'LIFESTYLE',subject:title})],return_tables:{}};return {ok:true,json:async()=>({ok:true,data})}};
 try{let first=await loadOfficialData();assert.equal(first.official.journey[0].subject,'第一版');title='已更新';let second=await loadOfficialData();assert.equal(second.official.journey[0].subject,'已更新');offline=true;let third=await loadOfficialData();assert.equal(third.source,'local-cache');assert.equal(third.stale,true);assert.equal(third.official.journey[0].subject,'已更新');}finally{globalThis.localStorage=oldStorage;globalThis.fetch=oldFetch;}
});

test('P07 shows calculated bank and saving results without the old four-card area or market chart',()=>{
 const session={scenario:'unified',currentAge:40,targetAge:50,annualContribution:10000,selectedTools:['cash','fixed_deposit','market'],assumptions:{existingDeposit:100000},policyYear:10};
 let h=draw('P3',[],session);
 assert.equal((h.match(/class="outcome-card/g)||[]).length,1);
 assert.doesNotMatch(h,/<summary><strong>定期存款|<summary><strong>股票／ETF/);
 const details=draw('P4',[],session); assert.doesNotMatch(details,/<summary><strong>定期存款|<summary><strong>股票／ETF/); assert.match(h,/定期存款 · 到期後再決定/); assert.match(h,/股票／ETF · 價值會波動/);
 assert.doesNotMatch(h,/data-market-chart|data-optional="market"/);
 assert.match(h,/HK\$ 200,000/); assert.doesNotMatch(h,/加入儲蓄計劃|未分開保證及非保證利益/);
 h=draw('P3',[],{...session,annualContribution:20000}); assert.match(h,/HK\$ 300,000/);
 h=draw('P3',[],{...session,selectedTools:['cash']}); assert.doesNotMatch(h,/<summary>定期存款|<summary>股票／ETF/);
});
