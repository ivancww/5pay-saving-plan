import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOURNEY_EDITOR_PAGES, journeyEditorRecords } from '../src/admin.js';

test('editor follows customer journey and includes fields from both sheets', () => {
  assert.deepEqual(JOURNEY_EDITOR_PAGES.map(([id]) => id),
    ['LIFESTYLE','MINDSET','P1','P2','GAP','CONCERNS','P3','P4','P7','P6','P11','P5','P12']);
  const values = {
    journey: [{record_id:'page05',page_id:'GAP',subject:'期望'}, {record_id:'goal-guide',page_id:'GAP',content:'引導'}],
    page_content: [
      {content_id:'v142-p06-age',page_id:'GAP',headline:'目前年齡'},
      {content_id:'v142-goal-age',page_id:'GAP',headline:'目標年齡'},
      {content_id:'gap-target',page_id:'GAP',headline:'被動收入'},
      {content_id:'unified-p1-cash',page_id:'P1',headline:'銀行'},
      {content_id:'legacy',page_id:'GAP',headline:'舊內容'}
    ]
  };
  assert.deepEqual(journeyEditorRecords(values,'GAP').map(r=>[r.domain,r.index]),
    [['journey',0],['journey',1],['page_content',0],['page_content',1],['page_content',2]]);
  assert.deepEqual(journeyEditorRecords(values,'P1').map(r=>r.index),[3]);
});
