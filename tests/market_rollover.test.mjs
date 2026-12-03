import assert from 'node:assert/strict';
import {installMarketRows,normalizedMarketSeries,marketChartObservations,simulateMarketHistory} from '../src/scenario2-market-history.js';
const ids=['hsi','tracker2800','spy','qqq'];
const mem=new Map();
const storage={getItem:key=>mem.get(key),setItem:(key,value)=>mem.set(key,value)};
function makeRows(start, latestDate, verified) {
  return ids.flatMap(id=>Array.from({length:240},(_,i)=>({instrument_id:id,observation_date:i===239?latestDate:new Date(Date.UTC(start.year,start.month+i,1)).toISOString().slice(0,10),unadjusted_close:100+i,basis:'price_ex_dividends',source_url:'https://example.test',verified_at:verified,rights_reference:'test'})));
}
const RealDate=Date;
try {
  globalThis.Date=class extends RealDate {constructor(...args){super(...(args.length?args:['2026-12-04T06:00:00Z']));} static now(){return new RealDate('2026-12-04T06:00:00Z').valueOf();}};
  assert.equal(installMarketRows(makeRows({year:2006,month:11},'2026-11-30','2026-12-04'),storage),true);
  let series=normalizedMarketSeries('qqq');
  assert.equal(series.observations.length,240);
  assert.equal(marketChartObservations(series).length,81);
  assert.equal(marketChartObservations(series).at(-1).year,'2026-11-30');
  globalThis.Date=class extends RealDate {constructor(...args){super(...(args.length?args:['2027-01-04T06:00:00Z']));} static now(){return new RealDate('2027-01-04T06:00:00Z').valueOf();}};
  assert.equal(installMarketRows(makeRows({year:2007,month:0},'2026-12-31','2027-01-04'),storage),true);
  series=normalizedMarketSeries('qqq');
  assert.equal(series.observations.length,240);
  assert.equal(series.observations.at(-2).year,'2026-11-01');
  assert.equal(series.observations.at(-1).year,'2026-12-31');
  const chart=marketChartObservations(series);
  assert.equal(chart.length,80);
  assert.equal(chart.filter(point=>point.year==='2026-12-31').length,1);
  const result=simulateMarketHistory({seriesKey:'qqq',principal:100000,startYear:'2026-11-01',endYear:'2026-12-31'});
  assert.ok(result.available);
  assert.ok(Math.abs(result.simulatedValue-100000*339/338)<1e-8);
} finally {globalThis.Date=RealDate;}
console.log('Rolling relabel, quarter deduplication and monthly simulation passed');
