import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createState } from '../src/state.js';
import { normalize } from '../src/data.js';
import { render, phaseComparison } from '../src/views.js';

const evidence = JSON.parse(readFileSync(new URL('../research/evidence/official-return-audit-2026-10-01.json', import.meta.url)));
const official = normalize({data:{return_tables:evidence.return_tables,withdrawal_strategies:evidence.withdrawal_strategies}});
official.flow = ['P5','P7'].map(page_id => ({page_id,title:page_id,subtitle:''}));

test('comparison keeps all choices and keeps back buttons inside the main card', () => {
  const state = createState({currentAge:40}), app = {innerHTML:''};
  state.session.scenario = 'unified'; state.pageId = 'P7'; state.history = ['P5'];
  state.session.comparisonStrategy = 'withdraw12_from15';
  render(app,state,official);
  assert.match(app.innerHTML,/class="unified-comparison"/);
  assert.match(app.innerHTML,/左右滑動查看更多/);
  assert.match(app.innerHTML,/class="card-back"[^]*data-action="back"/);
  assert.doesNotMatch(app.innerHTML,/class="page-control-row"/);
  assert.ok(app.innerHTML.indexOf('class="card-back"') < app.innerHTML.indexOf('</section>\n  </div>'));
  assert.match(app.innerHTML,/data-value="withdraw12_from15" aria-pressed="true"/);
  assert.match(app.innerHTML,/data-value="none" aria-pressed="false"/);
  assert.match(app.innerHTML,/id="withdrawal-explore-rail"/);
  assert.match(phaseComparison(state,official),/data-action="customer-view"/);
  state.pageId = 'P5'; render(app,state,official);
  assert.doesNotMatch(app.innerHTML,/class="page-control-row"/);
  assert.match(app.innerHTML,/class="card-back"[^]*data-action="back"/);
  state.history = []; render(app,state,official);
  assert.doesNotMatch(app.innerHTML,/class="card-back"/);
});

test('responsive styles retain complete age cards and compact strategy rows', () => {
  const css = readFileSync(new URL('../styles.css',import.meta.url),'utf8');
  assert.match(css,/\.unified-comparison \.strategy-grid \{ grid-template-columns: repeat\(5/);
  assert.match(css,/scroll-snap-type: x mandatory/);
  assert.match(css,/--visible-ages: 3/);
});
