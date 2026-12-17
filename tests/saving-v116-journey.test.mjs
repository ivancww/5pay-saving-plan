import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTargetYear, createState } from '../src/state.js';
import { render } from '../src/views.js';

test('target age selects an exact official year and safely handles gaps', () => {
  assert.deepEqual(resolveTargetYear([8, 13, 15, 20], 40, 55), {year:15,message:''});
  const gap = resolveTargetYear([8, 13, 15, 20], 40, 54);
  assert.equal(gap.year,13);
  assert.match(gap.message,/沒有插值/);
  assert.equal(resolveTargetYear([8, 13], null, 55).year,8);
  assert.equal(resolveTargetYear([8, 13], 40, 39).year,8);
  assert.equal(resolveTargetYear([], 40, 55).year,null);
});
test('P05 labels and guide use official data and preserve local edits', () => {
  const state=createState(), app={innerHTML:''};
  state.pageId='GAP';
  const official={page_content:[{page_id:'GAP',content_id:'gap-target',headline:'Sheet income'}],
    journey:[{record_id:'goal-guide',content:'Sheet guide',enabled:true}]};
  render(app,state,official,{cards:{'goal-guide':{headline:'Local guide'}}});
  assert.match(app.innerHTML,/Sheet income/);
  assert.match(app.innerHTML,/Local guide/);
  assert.match(app.innerHTML,/期望未來的財富/);
});
test('P06 only renders selected methods and supports the guide', () => {
  const state=createState(),app={innerHTML:''};
  state.pageId='CONCERNS';state.session.selectedTools=['market'];
  render(app,state,{journey:[{record_id:'concern-cash',condition:'全部',subject:'Bank'}, {record_id:'concern-market',condition:'選擇 market',subject:'Market'}, {record_id:'concern-guide',content:'Guide'}]});
  assert.match(app.innerHTML,/Market/);assert.doesNotMatch(app.innerHTML,/Bank/);assert.match(app.innerHTML,/Guide/);
});
