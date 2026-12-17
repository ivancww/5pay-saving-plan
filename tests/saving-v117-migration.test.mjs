import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync('gas/Code.gs','utf8');
const migration=source.slice(source.indexOf('function migrateSavingJourneyV117()'));
function fixture(custom=false) {
  const headers=['record_id','page_number','page_id','subject','content','condition','image_ref','sort_order','next_page','enabled'];
  const values=[headers,
    ['page09',9,'P7',custom?'自訂標題':'結合新增方法帶來的效果','','全部','',9,'P6',true],
    ['page10',10,'P6','透過持續累積，讓資產增長更接近你的目標','','全部','',10,'P5',true],
    ['page11',11,'P5','多期儲蓄及整體效果','','全部','',11,'',true],
    ['p09-target',9,'P7','你預期想要的效果','自訂對話','全部','',12,'',true]];
  const sheet={getDataRange:()=>({getValues:()=>structuredClone(values)}),
    getRange:(r,c,h=1,w=1)=>({
      setValue:v=>{values[r-1][c-1]=v;},
      setValues:rows=>{rows.forEach((row,i)=>{values[r-1+i] ||= [];row.forEach((v,j)=>{values[r-1+i][c-1+j]=v;});});}
    })};
  const context={SHEETS:{journey:'旅程呈現'},BOOTSTRAP_CACHE_KEY:'cache',
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    sheet_:()=>sheet,fail_:message=>{throw Error(message);},
    snapshotSheet_:()=>structuredClone(values),
    restoreSnapshot_:snapshot=>{values.splice(0,values.length,...snapshot);},
    SpreadsheetApp:{flush(){}},CacheService:{getScriptCache:()=>({remove(){}})}};
  vm.createContext(context);vm.runInContext(migration,context);
  return {values,run:()=>context.migrateSavingJourneyV117()};
}
test('journey migration preserves custom card content and is idempotent',()=>{
  const {values,run}=fixture();
  run();
  assert.equal(values[1][3],'了解具體運作');
  assert.equal(values[3][8],'P12');
  assert.equal(values[4][2],'P6');assert.equal(values[4][1],10);
  assert.equal(values[4][3],'你期望要到達的目標');assert.equal(values[4][4],'自訂對話');
  assert.equal(values[5][0],'page12');
  const after=structuredClone(values);run();assert.deepEqual(values,after);
});
test('customized baseline stops before writing',()=>{
  const {values,run}=fixture(true),before=structuredClone(values);
  assert.throws(run,/customized/);assert.deepEqual(values,before);
});
