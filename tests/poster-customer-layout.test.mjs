import {test} from 'node:test';
import assert from 'node:assert/strict';
import {posterCardContent,posterBankTableLayout} from '../src/pdf.js';
test('customer part exports results without interactive mode or strategy controls',()=>{
 const card={matches:selector=>selector==='.summary-part-card',
   querySelector:()=>({textContent:'第一份'}),
   querySelectorAll:selector=>selector==='p'?[{textContent:'60 歲 · 戶口價值 HK$ 500,000'}]:[{textContent:'自動滾存'}]};
 assert.deepEqual(posterCardContent(card),{title:'第一份',body:['60 歲 · 戶口價值 HK$ 500,000']});
});
test('bank comparison remains a table in the PNG',()=>{
 const rows=[['時間點','50 歲','55 歲'],['只放銀行','HK$ 100','HK$ 200'],['銀行＋Saving Plan','HK$ 120','HK$ 250'],['兩個安排相差','+HK$ 20','+HK$ 50']];
 const card={matches:selector=>selector==='.summary-bank-card',
   querySelectorAll:()=>rows.map(row=>({querySelectorAll:()=>row.map(textContent=>({textContent}))}))};
 const table=posterBankTableLayout(card,{measureText:s=>({width:s.length*12})},1040);
 assert.equal(table.widths.length,3);
 assert.deepEqual(table.rows[2].cells,[['銀行＋Saving Plan'],['HK$ 120'],['HK$ 250']]);
 assert.ok(table.height>0);
});
