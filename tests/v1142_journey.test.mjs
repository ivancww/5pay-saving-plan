import assert from 'node:assert/strict';
import { createState } from '../src/state.js';
import { lifestyleLabels, render, targetAgeOutcome } from '../src/views.js';
import { applyLocalOverrides } from '../src/data.js';
const official=applyLocalOverrides({flow:Array.from({length:7},(_,i)=>({page_id:`P${i+1}`,order:i+1,enabled:true})),page_content:[{page_id:'GAP',content_id:'v142-goal-capital',headline:'Sheet 目標總額',enabled:true},{page_id:'P3',content_id:'v142-outcome-bank',headline:'Sheet 銀行',enabled:true}],return_tables:{'自動滾存':[{policy_year:10,multiplier:2}]},strategyMap:{none:'自動滾存'},strategies:[],current_methods:[]});
const state=createState(); const app={innerHTML:''};
assert.equal(state.pageId,'LIFESTYLE');
render(app,state,official); for (const label of ['享受生活','被動收入','實現夢想','提升生活質素']) assert.match(app.innerHTML,new RegExp(label)); assert.equal((app.innerHTML.match(/data-action="toggle-lifestyle"/g)||[]).length,4); state.pageId='MINDSET'; render(app,state,official); assert.doesNotMatch(app.innerHTML,/data-action="toggle-mindset"/);
state.session.lifestyles=['work']; state.pageId='MINDSET'; render(app,state,official); assert.match(app.innerHTML,/lifestyle-work\.webp/); assert.match(app.innerHTML,/每月多一份被動收入/); assert.doesNotMatch(app.innerHTML,/lifestyle-family\.webp/);
state.pageId='P2'; render(app,state,official); assert.match(app.innerHTML,/被動收入/); assert.match(app.innerHTML,/現有的安排/); assert.equal((app.innerHTML.match(/data-action="select-confidence"/g)||[]).length,4);
state.pageId='GAP'; render(app,state,official); assert.match(app.innerHTML,/Sheet 目標總額/); assert.match(app.innerHTML,/data-field="targetMonthly"/); assert.match(app.innerHTML,/data-field="currentAge"/); assert.doesNotMatch(app.innerHTML,/data-field="existingMonthly"|data-gap-result/);
state.session.selectedTools=['cash','fixed_deposit','market'];state.session.currentAge=40;state.session.targetAge=50;state.session.annualContribution=10000;state.session.targetCapital=250000;state.session.targetMonthly=20000;state.session.assumptions.existingDeposit=100000;
state.pageId='P3'; render(app,state,official); assert.match(app.innerHTML,/HK\$ 200,000/); assert.doesNotMatch(app.innerHTML,/data-preview-strategy/); assert.doesNotMatch(app.innerHTML,/data-market-chart|data-optional="market"/); state.session.selectedTools=['fixed_deposit']; state.pageId='P3'; render(app,state,official); assert.match(app.innerHTML,/續期息率/);
const deselected=targetAgeOutcome({...state.session,selectedTools:[],marketPrincipal:10000},official); assert.equal((deselected.match(/class="outcome-card/g)||[]).length,2); assert.match(deselected,/合計 HK\$ 250,000/); 
const noRow=targetAgeOutcome({...state.session,targetAge:51},official);assert.doesNotMatch(noRow,/官方總值 HK\$/);
assert.match(targetAgeOutcome(state.session,official,{cards:{'v142-outcome-bank':{headline:'User 銀行'}}}),/User 銀行/);
state.customerView=true;render(app,state,official);assert.match(app.innerHTML,/期望總金額：HK\$ 250,000/);assert.match(app.innerHTML,/期望每月收入：HK\$ 20,000/);assert.doesNotMatch(app.innerHTML,/邁向目標的可能性/);assert.match(app.innerHTML,/客人現有安排/);

const selected={...state.session,selectedTools:['fixed_deposit'],assumptions:{fixedDeposits:[{principal:100000,termYears:2,annualRate:3}]},previewStrategyCode:'take'};
const o={...official,strategies:[{strategy_code:'take',start_year:8,withdraw_rate:.07,sheet_name:'take',display_name:'第八年領取'}],strategyMap:{...official.strategyMap,take:'take'},return_tables:{...official.return_tables,take:[{policy_year:10,multiplier:1,withdrawal_rate:.07}]}};
const known=targetAgeOutcome(selected,o);assert.match(known,/今期到期金額 HK\$ 106,090/);assert.match(known,/每年領取 HK\$ 3,500/);assert.match(known,/每月等值 HK\$ 292/);assert.match(known,/續期利率和條件尚未確定/);assert.match(known,/只作換算|年領金額除以 12/);assert.doesNotMatch(known,/未有足夠資料計算所選安排的每月等值/);
assert.doesNotMatch(targetAgeOutcome({...selected,assumptions:{fixedDeposits:[{principal:100000,termYears:2,annualRate:null}]}},o),/今期到期金額 HK\$/);
assert.doesNotMatch(targetAgeOutcome({...selected,targetAge:51},o),/每月等值 HK\$/);

const configured={...official,page_content:[...official.page_content,{page_id:'MINDSET',content_id:'v142-p02-work',headline:'Sheet 自訂問題',enabled:true},{page_id:'P2',content_id:'v142-p04-question',headline:'Sheet 自訂橋樑',enabled:true}]};
state.customerView=false;state.pageId='MINDSET';render(app,state,configured);assert.match(app.innerHTML,/Sheet 自訂問題/);render(app,state,configured,{cards:{'v142-p02-work':{headline:'User 問題'}}});assert.match(app.innerHTML,/User 問題/);
state.pageId='P2';render(app,state,configured);assert.match(app.innerHTML,/Sheet 自訂橋樑/);

const withTitle={...configured,page_content:[...configured.page_content,{page_id:'P2',content_id:'v150-title-P2',headline:'Sheet 橋樑標題',subtext:'Sheet 副題',enabled:true}]};
state.pageId='P2';render(app,state,withTitle);assert.match(app.innerHTML,/Sheet 橋樑標題/);assert.match(app.innerHTML,/Sheet 副題/);render(app,state,withTitle,{pages:{P2:{title:'User 橋樑標題'}}});assert.match(app.innerHTML,/User 橋樑標題/);

const lifestyleConfig={...official,page_content:[...official.page_content,{page_id:'LIFESTYLE',content_id:'v142-lifestyle-work',headline:'Sheet 自主生活',enabled:true}]};
assert.equal(lifestyleLabels(lifestyleConfig).work,'Sheet 自主生活');
state.customerView=false;state.session.lifestyles=['work'];state.pageId='MINDSET';render(app,state,lifestyleConfig);assert.match(app.innerHTML,/Sheet 自主生活/);
state.pageId='P2';render(app,state,lifestyleConfig);assert.match(app.innerHTML,/Sheet 自主生活/);
assert.equal(lifestyleLabels(lifestyleConfig,{cards:{'v142-lifestyle-work':{headline:'User 自主生活'}}}).work,'User 自主生活');

// Official journey configuration drives P09 labels without changing amounts.
state.customerView=false;state.pageId='P6';
const p09={...official,journey:[{record_id:'p09-auto',subject:'自訂滾存',enabled:true},{record_id:'p09-passive',subject:'自訂收入',enabled:true},{record_id:'p09-target',subject:'自訂期望',enabled:true},{record_id:'p09-bank',subject:'自訂銀行',enabled:true},{record_id:'p09-bank-saving',subject:'自訂組合',enabled:true}]};
render(app,state,p09);
for(const label of ['自訂滾存','自訂收入','自訂期望','自訂銀行','自訂組合','HK$ 250,000']) assert.ok(app.innerHTML.includes(label),label);

// Existing Sheet records retain their stable IDs while the label is updated.
const legacyWork={...official,journey:[{record_id:'card-work',subject:'自由自主',enabled:true},{record_id:'prompt-work',content:'如果工作變成選擇而非必須，你最想保留甚麼自由？',enabled:true}]};
assert.equal(lifestyleLabels(legacyWork).work,'被動收入');
state.session.lifestyles=['work'];state.pageId='MINDSET';render(app,state,legacyWork);
assert.match(app.innerHTML,/被動收入/);assert.doesNotMatch(app.innerHTML,/工作變成選擇/);
