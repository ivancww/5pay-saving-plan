const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const headers = ['instrument_id','observation_date','unadjusted_close','basis','source_url','verified_at','rights_reference'];
let values = [headers.slice()], failNextRead = false, didWrite = false;
const sheet = {
  getLastRow: () => values.length,
  getLastColumn: () => 7,
  getMaxRows: () => 1000,
  getParent: () => ({ getSpreadsheetTimeZone: () => 'Asia/Hong_Kong' }),
  getRange: (r, c, n, cols) => ({
    getValues: () => {
      if (failNextRead && didWrite && r > 1) { failNextRead = false; return [['mismatch']]; }
      return Array.from({length:n}, (_,i) => (values[r-1+i] || Array(7).fill('')).slice(c-1,c-1+cols));
    },
    getFormulas: () => Array.from({length:n}, () => Array(cols).fill('')),
    setValues: data => { didWrite = true; for (let i=0;i<data.length;i++) values[r-1+i]=data[i].slice(); }
  })
};
let requests = [], responseIndex = 0;
const context = { sheet_: () => sheet, SpreadsheetApp: { flush() {} }, Object, Array, Map, Set, Number, String, Date, JSON, Error, encodeURIComponent,
  Utilities: { formatDate: d => d.toISOString().slice(0,10) } };
vm.runInNewContext(readFileSync('gas/FutuMarket.gs','utf8'), context);
const calendar = [{time:'2026-01-30'},{time:'2026-02-27'}];
const bars = [{date:20260130,close:10},{date:20260227,close:12}];
const monthly = context.futuMonthlyRows_('qqq','2026-01-01','2026-02-28',calendar,bars,'2026-03-01');
assert.equal(monthly.length,2);
assert.equal(monthly[1][1],'2026-02-27');
assert.throws(()=>context.futuMonthlyRows_('qqq','2026-01-01','2026-02-28',calendar,bars.slice(0,1),'2026-03-01'),/Missing/);
assert.throws(()=>context.futuMonthlyRows_('qqq','2026-01-01','2026-02-28',calendar,[...bars,bars[1]],'2026-03-01'),/Invalid/);
function fixture(offset) {
  return ['hsi','tracker2800','spy','qqq'].flatMap(id => Array.from({length:240},(_,i) => {
    const date = new Date(Date.UTC(2006, 11 + i + offset, 1)).toISOString().slice(0,10);
    return [id,date,100+i,'price_ex_dividends','https://open.futunn.com','2026-12-04','FUTU_DISPLAY_RIGHTS_CONFIRMED'];
  }));
}
const oldRows = fixture(0), newRows = fixture(1);
assert.throws(()=>context.futuCommitRows_(monthly),/Incomplete rolling window/);
context.futuCommitRows_(oldRows);
assert.equal(values.length,961);
context.futuCommitRows_(oldRows);
assert.equal(values.length,961);
const duplicate = oldRows.map(row => row.slice());
duplicate[1][1] = duplicate[0][1];
assert.throws(() => context.futuCommitRows_(duplicate), /Duplicate or missing month/);
const before = JSON.stringify(values);
didWrite = false; failNextRead = true;
assert.throws(()=>context.futuCommitRows_(newRows),/Read-back mismatch/);
assert.equal(JSON.stringify(values),before);
context.futuCommitRows_(newRows);
assert.equal(values.length,961);
assert.equal(values[1][1],'2007-01-01');
assert.equal(values[240][1],'2026-12-01');
context.futuSignedGet_ = (path, params) => {
 requests.push({path,params});
 return responseIndex++ === 0 ? { data:{kline_list:[bars[1]],next_time:123},pagination:{has_more:true} } : {data:{kline_list:[bars[0]]},pagination:{has_more:false}};
};
assert.equal(context.futuHistoryAll_('spy','2026-01-01','2026-02-28').length,2);
assert.equal(requests[1].params.next_time,123);
assert.equal(requests[0].params.autype,0);
let verifiedOperation = '';
context.APP_ID = '5pay';
context.fail_ = message => { throw new Error(message); };
context.verifyAdminSession_ = (proof, operation) => { if (proof !== 'valid') throw new Error('denied'); verifiedOperation = operation; };
context.PropertiesService = { getScriptProperties: () => ({ getProperty: () => '' }) };
assert.throws(() => context.futuAdminRequest_({appId:'5pay',adminSessionProof:'invalid',mode:'diagnostics'}),/denied/);
assert.equal(context.futuAdminRequest_({appId:'5pay',adminSessionProof:'valid',mode:'diagnostics'}).configured,false);
assert.equal(verifiedOperation,'5pay:official-write:configuration');
assert.throws(() => context.futuAdminRequest_({appId:'other',adminSessionProof:'valid',mode:'refresh'}),/Invalid App ID/);
const fakeProps = new Map([['FUTU_MARKET_UPDATE_ENABLED','true'],['FUTU_DISPLAY_RIGHTS_CONFIRMED','true']]);
context.PropertiesService = { getScriptProperties: () => ({ getProperty: key => fakeProps.get(key), setProperty: (key,value) => fakeProps.set(key,value), deleteProperty: key => fakeProps.delete(key) }) };
let acquired = 0, fail = false;
context.LockService = { getScriptLock: () => ({ waitLock: () => { acquired++; }, releaseLock: () => { acquired--; } }) };
const originalRollingRows = context.futuRollingRows_;
context.futuRollingRows_ = () => { if (fail) throw new Error('source unavailable'); return oldRows; };
context.futuStatus_ = () => ({status:fakeProps.get('FUTU_MARKET_STATUS')});
assert.equal(context.futuUpdate_('refresh').success,true);
assert.equal(acquired,0);
const completed = JSON.stringify(values);
fail = true;
assert.throws(()=>context.futuUpdate_('refresh'),/source or Sheet operation failed/);
assert.equal(JSON.stringify(values),completed);
assert.equal(fakeProps.get('FUTU_MARKET_STATUS'),'failed');
fakeProps.set('FUTU_MARKET_UPDATE_ENABLED','false');
assert.throws(()=>context.futuUpdate_('refresh'),/not enabled/);
assert.equal(acquired,0);
console.log('Rolling snapshot, read-back rollback, pagination and authorization passed');
// Daily trigger retries within days 1–7 until the first success of the month.
let today = '2026-03-01', updates = 0, lastSuccess = '';
context.Date = class extends Date { constructor(...args) { super(...(args.length ? args : [today+'T03:00:00Z'])); } };
context.Utilities.formatDate = (date,zone,format) => format === 'yyyy-MM' ? date.toISOString().slice(0,7) : date.toISOString().slice(0,10);
context.futuStatus_ = () => ({last_success:lastSuccess});
context.futuUpdate_ = () => { updates++; };
context.futuMonthlyTrigger(); assert.equal(updates,1);
today='2026-03-07'; context.futuMonthlyTrigger(); assert.equal(updates,2);
lastSuccess='2026-03-07T04:00:00Z'; context.futuMonthlyTrigger(); assert.equal(updates,2);
lastSuccess=''; today='2026-03-08'; context.futuMonthlyTrigger(); assert.equal(updates,2);
let count=0;
fakeProps.set('FUTU_MARKET_UPDATE_ENABLED','true');
context.ScriptApp={getProjectTriggers:()=>Array.from({length:count},()=>({getHandlerFunction:()=> 'futuMonthlyTrigger'})),newTrigger:()=>({timeBased(){return this},everyDays(){return this},atHour(){return this},inTimezone(){return this},create(){count++;return this}})};
context.installFutuMarketTrigger(); assert.equal(count,1);
context.installFutuMarketTrigger(); assert.equal(count,1);
count=2; assert.throws(()=>context.installFutuMarketTrigger(),/Duplicate/);
console.log('Trigger retry window and duplicate trigger prevention passed');
// Verify the Futu rolling request preserves month-start labels and latest trading day.
context.futuRollingRows_ = originalRollingRows;
context.futuSignedGet_ = (path, params) => {
 assert.equal(params.ktype,4); assert.equal(params.autype,0); assert.equal(params.start,'2006-03-01'); assert.equal(params.end,'2026-02-28');
 const kline_list=Array.from({length:240},(_,i)=>({date:Number(new Date(Date.UTC(2006,2+i,1)).toISOString().slice(0,10).replace(/-/g,'')),close:100+i}));
 return {data:{kline_list}};
};
context.futuHistoryPage_=()=>({data:{kline_list:[{date:20260227,close:339}]}});
context.futuTradingDays_=()=>({trading_days:[{time:'2026-02-26'},{time:'2026-02-27'}]});
const rolling=context.futuRollingRows_();
assert.equal(rolling.length,960);
for (const id of ['hsi','tracker2800','spy','qqq']) {
 const instrumentRows=rolling.filter(row=>row[0]===id);
 assert.equal(instrumentRows.length,240);
 assert.equal(instrumentRows[0][1],'2006-03-01');
 assert.equal(instrumentRows.at(-2)[1],'2026-01-01');
 assert.equal(instrumentRows.at(-1)[1],'2026-02-27');
}
context.futuHistoryPage_=()=>({data:{kline_list:[{date:20260226,close:339}]}});
assert.throws(()=>context.futuRollingRows_(),/Latest close mismatch/);
console.log('Four-instrument rolling window and actual last trading day passed');
