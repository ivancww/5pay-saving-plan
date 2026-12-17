import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function setup(extra = []) {
  const names = ['Saving_Flow','Saving_Page_Content','Saving_Routing','Saving_Current_Methods','Saving_Withdrawal_Strategies','Saving_Customer_View','Saving_System','Saving_Market_Monthly',...extra];
  const sheets = new Map();
  for (const name of names) {
    const sheet = { name, getName() { return this.name; }, setName(next) {
      if (sheets.has(next)) throw Error('duplicate');
      sheets.delete(this.name); this.name = next; sheets.set(next,this);
    }};
    sheets.set(name,sheet);
  }
  const book = { getSheetByName: name => sheets.get(name) || null };
  const context = vm.createContext({
    SpreadsheetApp: { getActive: () => book, flush() {} },
    LockService: { getScriptLock: () => ({waitLock() {}, releaseLock() {}}) },
    CacheService: { getScriptCache: () => ({remove() {}}) }
  });
  vm.runInContext(readFileSync(new URL('../gas/Code.gs', import.meta.url), 'utf8'), context);
  return {context,sheets};
}
test('Chinese Sheet migration preserves identity and can be repeated', () => {
  const {context,sheets} = setup();
  const original = sheets.get('Saving_Flow');
  assert.equal(context.renameSavingSheetsToChinese().length,8);
  assert.equal(context.sheet_('Saving_Flow'),original);
  assert.equal(sheets.get('銷售流程'),original);
  assert.equal(context.renameSavingSheetsToChinese().length,0);
});
test('ambiguous names stop migration before any rename', () => {
  const {context,sheets} = setup(['頁面內容']);
  assert.throws(() => context.renameSavingSheetsToChinese(),/Both Sheet names/);
  assert.ok(sheets.has('Saving_Flow'));
  assert.throws(() => context.sheet_('Saving_Page_Content'),/Ambiguous Sheet/);
});
