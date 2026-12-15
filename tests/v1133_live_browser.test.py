"""Read-only live GAS and browser integration; no production writes."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
import json, os
endpoint='https://script.google.com/macros/s/AKfycbw_tBrwEiGfaZSNBgLwv1eNyjG8KEWj0QeHZZPANh5endIuPfwl8HMT6LujWWqSXZaKRg/exec'
with urlopen(endpoint+'?action=content',timeout=60) as response:
    payload=json.load(response)
assert payload['ok'] is True
data=payload['data']
ids={row['content_id']:row for row in data['page_content']}
for key in ['v142-goal-age','v142-goal-capital','v142-outcome-bank','v142-outcome-fixed','v142-outcome-fixed-note','v142-outcome-market','v142-outcome-market-note','v142-outcome-saving','v142-lifestyle-enjoy','v142-lifestyle-work','v142-lifestyle-family','v142-lifestyle-future','v142-p02-enjoy','v142-p02-work','v142-p02-family','v142-p02-future','v142-p04-current','v142-p04-future','v142-p04-question','v142-p05-question','v142-p06-age','v142-title-LIFESTYLE','v142-title-MINDSET','v142-title-P1','v142-title-P2','v142-title-CONCERNS','v142-title-GAP','v142-title-P3','v142-title-P4']:
 assert key in ids, key
assert [ids['v142-lifestyle-'+key]['headline'] for key in ['enjoy','work','family','future']]==['享受生活','自由自主','實現夢想','提升生活質素']
flow=next(x for x in data['flow'] if x['page_id']=='CONCERNS')
assert flow['enabled'] is False and flow['title']=='現有理財安排，你有冇以下顧慮？'
records={x['content_id']:x for x in data['page_content'] if x['page_id']=='CONCERNS'}
assert all('v141-question-'+key in records for key in ['inflation','market','deposit','income','guide'])
sentence='你現有嘅安排，可以帶來你期望嘅效果嗎？'
assert records['v141-question-guide']['headline']==sentence
assert next(x for x in data['routing'] if x['route_id']=='concerns_to_inputs')['enabled'] is False
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler); Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as pw:
  executable=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if os.path.exists('/usr/bin/chromium') else None)
  browser=pw.chromium.launch(executable_path=executable,args=['--no-sandbox'])
  context=browser.new_context(viewport={'width':834,'height':1194})
  page=context.new_page(); page.set_default_timeout(90000)
  responses=[]
  page.on('response',lambda r: responses.append((r.url,r.status)))
  url=f'http://127.0.0.1:{server.server_port}/'; page.goto(url)
  page.wait_for_function("localStorage.getItem('ava-saving-official-cache-v1') !== null")
  assert any('action=bootstrap' in u and status < 400 for u,status in responses), 'browser did not receive production bootstrap'
  cache=page.evaluate("JSON.parse(localStorage.getItem('ava-saving-official-cache-v1'))")
  assert any(x['page_id']=='CONCERNS' and x['enabled'] is False for x in cache['stagedFlow'])
  page.locator('[data-action="toggle-lifestyle"][data-value="work"]').click();page.locator('[data-action="continue-lifestyle"]').click();assert page.locator('[data-journey-content="v142-p02-work"]').inner_text()==ids['v142-p02-work']['headline'];page.locator('[data-action="continue-mindset"]').click()
  page.locator('[data-action="toggle-unified-tool"]').first.click();page.locator('[data-action="continue-unified-tools"]').click()
  page.locator('[data-action="continue-unified-purpose"]').click()
  assert page.locator('#page-title').inner_text()=='你有冇諗過以下情況？'
  assert page.locator('[data-concerns-guide]').inner_text()==sentence
  assert page.locator('[data-concerns-guide]').inner_text()==sentence
  page.locator('[data-action="continue-concerns"]').click();page.locator('[data-action="back"]').click()
  assert page.locator('[data-concerns-guide]').count()==1
  page.locator('#header-expand').click() if page.locator('.app-header').evaluate('(e)=>e.classList.contains("is-collapsed")') else None;page.locator('.header-menu summary').click();page.locator('#edit-toggle').click();page.locator('.edit-panel details summary').click()
  page.locator('[data-edit-card="v141-question-guide"][data-edit-part="headline"]').fill('測試引導')
  page.locator('[data-action="save-override"]').click()
  page.evaluate("navigator.serviceWorker.ready")
  page.wait_for_function('navigator.serviceWorker.controller !== null')
  page.reload();page.locator('[data-action="continue-lifestyle"]').click();page.locator('[data-action="continue-mindset"]').click()
  page.locator('[data-action="toggle-unified-tool"]').first.click();page.locator('[data-action="continue-unified-tools"]').click()
  page.locator('[data-action="continue-unified-purpose"]').click()
  assert '測試引導' in page.locator('.flow-body').inner_text()
  context.set_offline(True);page.reload();page.wait_for_function("[...document.querySelectorAll(\".lifestyle-card img\")].length === 4 && [...document.querySelectorAll(\".lifestyle-card img\")].every(img => img.complete && img.naturalWidth > 0)");assert page.evaluate("Promise.all([\"inflation\",\"market\",\"deposit\",\"income\"].map(k => caches.match(\"./assets/concern-\" + k + \".svg\"))).then(results => results.every(Boolean))");page.locator('[data-action="continue-lifestyle"]').click();page.locator('[data-action="continue-mindset"]').click()
  page.locator('[data-action="toggle-unified-tool"]').first.click();page.locator('[data-action="continue-unified-tools"]').click()
  page.locator('[data-action="continue-unified-purpose"]').click()
  assert '測試引導' in page.locator('.flow-body').inner_text()
  page.locator('[data-action="continue-concerns"]').click()
  page.locator('#customer-age').fill('40');page.locator('[data-field="targetAge"]').fill('55');page.locator('[data-field="targetMonthly"]').fill('30000');page.locator('[data-field="targetCapital"]').fill('2000000')
  page.locator('[data-action="continue-gap"]').click()
  page.locator('#annual-contribution').fill('50000');page.locator('#existing-deposit').fill('200000')
  assert page.locator('[data-target-age-outcome] .outcome-card').count()==2
  assert '55 歲時的效果' in page.locator('[data-target-age-outcome]').inner_text()
  page.locator('#header-expand').click() if page.locator('.app-header').evaluate('(e)=>e.classList.contains("is-collapsed")') else None;page.locator('.header-menu').evaluate('(e)=>e.open=true');page.locator('#customer-view-button').click()
  assert 'HK$ 2,000,000' in page.locator('.customer-personal').inner_text()
  assert page.locator('.customer-poster-outcome .outcome-card').count()==2
  with page.expect_download() as downloaded: page.locator('[data-action="poster-save"]').click()
  with open(downloaded.value.path(),'rb') as picture: assert picture.read(8)==b'\x89PNG\r\n\x1a\n'
  browser.close()
finally: server.shutdown()
print('Live GAS, staged flow, selections, local overrides and offline reopen passed')
