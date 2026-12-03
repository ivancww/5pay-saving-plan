const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const headers = ['instrument_id','observation_date','unadjusted_close','basis','source_url','verified_at','rights_reference'];
let values = [headers.slice()], badRead = false;
const sheet = {
  getLastRow: () => values.length,
  getLastColumn: () => 7,
  getMaxRows: () => 1000,
  getRange: (r, c, n, cols) => ({
    getValues: () => badRead && r > 1 ? [['mismatch']] : values.slice(r-1,r-1+n).map(row => row.slice(c-1,c-1+cols)),
    setValues: data => { for (let i=0;i<data.length;i++) values[r-1+i]=data[i].slice(); },
    clearContent: () => { values.length = r - 1; }
  })
};
let requests = [], responseIndex = 0;
const context = {
  sheet_: () => sheet,
  readMarketHistory_: () => ({rows:values.slice(1).map(row=>Object.fromEntries(headers.map((h,i)=>[h,row[i]])))}),
  SpreadsheetApp: { flush() {} },
  Object, Array, Map, Set, Number, String, Date, JSON, Error, encodeURIComponent
};
vm.runInNewContext(readFileSync('gas/FutuMarket.gs','utf8'), context);
const calendar = [{time:'2026-01-30'},{time:'2026-02-27'}];
const bars = [{date:20260130,close:10},{date:20260227,close:12}];
let rows = context.futuMonthlyRows_('qqq','2026-01-01','2026-02-28',calendar,bars,'2026-03-01');
assert.equal(rows.length,2);
assert.equal(rows[1][1],'2026-02-27');
assert.throws(()=>context.futuMonthlyRows_('qqq','2026-01-01','2026-02-28',calendar,bars.slice(0,1),'2026-03-01'),/Missing/);
assert.throws(()=>context.futuMonthlyRows_('qqq','2026-01-01','2026-02-28',calendar,[...bars,bars[1]],'2026-03-01'),/Invalid/);
context.futuCommitRows_(rows);
assert.equal(values.length,3);
context.futuCommitRows_(rows);
assert.equal(values.length,3);
const conflict = rows.map(row=>Array.from(row)); conflict[1][2]=99;
assert.throws(()=>context.futuCommitRows_(conflict),/Conflicting/);
assert.equal(values.length,3);
const extra = [['spy','2026-02-27',50,'price_ex_dividends','https://open.futunn.com','2026-03-01','verified']];
badRead = true;
assert.throws(()=>context.futuCommitRows_(extra),/mismatch/);
badRead = false;
assert.equal(values.length,3);
context.futuSignedGet_ = (path, params) => {
 requests.push({path,params});
 return responseIndex++ === 0 ? { data:{kline_list:[bars[1]],next_time:123},pagination:{has_more:true} } : {data:{kline_list:[bars[0]]},pagination:{has_more:false}};
};
const all = context.futuHistoryAll_('spy','2026-01-01','2026-02-28');
assert.equal(all.length,2);
assert.equal(requests[1].params.next_time,123);
assert.equal(requests[0].params.autype,0);
console.log('Month-end, pagination, duplicate, conflict and rollback checks passed');
let verifiedOperation = '';
context.APP_ID = '5pay';
context.fail_ = message => { throw new Error(message); };
context.verifyAdminSession_ = (proof, operation) => { if (proof !== 'valid') throw new Error('denied'); verifiedOperation = operation; };
context.PropertiesService = { getScriptProperties: () => ({ getProperty: () => '' }) };
assert.throws(() => context.futuAdminRequest_({appId:'5pay',adminSessionProof:'invalid',mode:'diagnostics'}),/denied/);
const diag = context.futuAdminRequest_({appId:'5pay',adminSessionProof:'valid',mode:'diagnostics'});
assert.equal(diag.configured,false);
assert.equal(verifiedOperation,'5pay:official-write:configuration');
assert.throws(() => context.futuAdminRequest_({appId:'other',adminSessionProof:'valid',mode:'refresh'}),/Invalid App ID/);
// Exercise the full update against a deterministic, isolated Sheet and quote provider.
const fakeProps = new Map([['FUTU_MARKET_UPDATE_ENABLED','true'],['FUTU_DISPLAY_RIGHTS_CONFIRMED','true']]);
context.PropertiesService = { getScriptProperties: () => ({ getProperty: key => fakeProps.get(key), setProperty: (key,value) => fakeProps.set(key,value), deleteProperty: key => fakeProps.delete(key) }) };
let acquired = 0;
context.LockService = { getScriptLock: () => ({ waitLock: () => { acquired++; }, releaseLock: () => { acquired--; } }) };
const RealDate = Date;
context.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : ['2026-03-02T03:00:00Z'])); } static now() { return new RealDate('2026-03-02T03:00:00Z').valueOf(); } };
context.Utilities = { formatDate: (date,zone,format) => format === 'yyyy-MM' ? date.toISOString().slice(0,7) : date.toISOString().slice(0,10) };
context.futuTradingDays_ = () => ({trading_days:[{time:'2026-02-27'}]});
let fail = false;
context.futuHistoryAll_ = () => fail ? [] : [{date:20260227,close:12}];
values = [headers.slice()];
const result = context.futuUpdate_('refresh');
assert.equal(result.success,true);
assert.equal(values.length,5);
assert.deepEqual(values.slice(1).map(row=>row[0]).sort(),['hsi','qqq','spy','tracker2800']);
assert.equal(acquired,0);
context.futuUpdate_('refresh');
assert.equal(values.length,5);
fail = true;
assert.throws(()=>context.futuUpdate_('refresh'),/verify the market Sheet/);
assert.equal(values.length,5);
assert.equal(fakeProps.get('FUTU_MARKET_STATUS'),'failed');
fakeProps.set('FUTU_MARKET_UPDATE_ENABLED','false');
assert.throws(()=>context.futuUpdate_('refresh'),/not enabled/);
assert.equal(acquired,0);
