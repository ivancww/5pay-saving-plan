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
flow=next(x for x in data['flow'] if x['page_id']=='CONCERNS')
assert flow['enabled'] is False and flow['title']=='現有理財安排，你有冇以下顧慮？'
records={x['content_id']:x for x in data['page_content'] if x['page_id']=='CONCERNS'}
assert len(records)==5
sentence='如果唔需要改變你現有嘅理財安排，而可以減少部分未來嘅不確定性，你會唔會想了解一下？'
assert records['concerns-guide']['headline']==sentence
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
  page.locator('[data-action="continue-lifestyle"]').click();page.locator('[data-action="toggle-mindset"]').first.click();page.locator('[data-action="continue-mindset"]').click()
  page.locator('[data-action="toggle-unified-tool"]').first.click();page.locator('[data-action="continue-unified-tools"]').click()
  page.locator('[data-action="select-unified-purpose"]').first.click();page.locator('[data-action="continue-unified-purpose"]').click()
  assert page.locator('#page-title').inner_text()==flow['title']
  assert page.locator('[data-concerns-guide]').inner_text()==sentence
  buttons=page.locator('[data-action="toggle-concern"]');assert buttons.count()==4
  for i,k in enumerate(['inflation','market','deposit','income']):
   assert buttons.nth(i).locator('strong').inner_text()==records['concern-'+k]['headline']
   assert buttons.nth(i).locator('small').inner_text()==records['concern-'+k]['subtext']
  page.locator('[data-action="continue-concerns"]').click();page.locator('[data-action="back"]').click()
  for i in range(4): buttons.nth(i).click()
  assert page.locator('[data-action="toggle-concern"][aria-pressed="true"]').count()==4
  buttons.nth(0).click();page.locator('[data-action="continue-concerns"]').click();page.locator('[data-action="back"]').click()
  assert page.locator('[data-action="toggle-concern"][aria-pressed="true"]').count()==3
  page.locator('#edit-toggle').click();page.locator('.edit-panel details summary').click()
  page.locator('[data-edit-card="concern-inflation"][data-edit-part="headline"]').fill('測試儲存')
  page.locator('[data-edit-card="concerns-guide"][data-edit-part="headline"]').fill('測試引導')
  page.locator('[data-action="save-override"]').click()
  page.evaluate("navigator.serviceWorker.ready")
  page.wait_for_function('navigator.serviceWorker.controller !== null')
  page.reload();page.locator('[data-action="continue-lifestyle"]').click();page.locator('[data-action="toggle-mindset"]').first.click();page.locator('[data-action="continue-mindset"]').click()
  page.locator('[data-action="toggle-unified-tool"]').first.click();page.locator('[data-action="continue-unified-tools"]').click()
  page.locator('[data-action="select-unified-purpose"]').first.click();page.locator('[data-action="continue-unified-purpose"]').click()
  assert '測試儲存' in page.locator('.flow-body').inner_text() and '測試引導' in page.locator('.flow-body').inner_text()
  context.set_offline(True);page.reload();page.wait_for_function("[...document.querySelectorAll(\".lifestyle-card img\")].length === 4 && [...document.querySelectorAll(\".lifestyle-card img\")].every(img => img.complete && img.naturalWidth > 0)");assert page.evaluate("Promise.all([\"inflation\",\"market\",\"deposit\",\"income\"].map(k => caches.match(\"./assets/concern-\" + k + \".svg\"))).then(results => results.every(Boolean))");page.locator('[data-action="continue-lifestyle"]').click();page.locator('[data-action="toggle-mindset"]').first.click();page.locator('[data-action="continue-mindset"]').click()
  page.locator('[data-action="toggle-unified-tool"]').first.click();page.locator('[data-action="continue-unified-tools"]').click()
  page.locator('[data-action="select-unified-purpose"]').first.click();page.locator('[data-action="continue-unified-purpose"]').click()
  assert '測試儲存' in page.locator('.flow-body').inner_text() and '測試引導' in page.locator('.flow-body').inner_text()
  browser.close()
finally: server.shutdown()
print('Live GAS, staged flow, selections, local overrides and offline reopen passed')
