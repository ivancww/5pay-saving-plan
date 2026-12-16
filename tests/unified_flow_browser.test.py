"""V1.15 journey with synthetic Official data; no production writes."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlparse
from pathlib import Path
from playwright.sync_api import sync_playwright
import csv, json, os

flow = [dict(page_id=f'P{n}', order=n, title=f'P{n}', enabled=True) for n in range(1, 8)]
with open('docs/v1150/journey.csv', encoding='utf-8', newline='') as source:
    journey = list(csv.DictReader(source))
for row in journey:
    row['page_number'] = int(row['page_number'])
    row['sort_order'] = int(row['sort_order'])
    row['enabled'] = row['enabled'] == 'TRUE'
tables = {'自動滾存': [dict(policy_year=y, multiplier=1.2+y/100) for y in (8, 13, 14, 15)]}
bootstrap = dict(flow=flow, page_content=[], routing=[], current_methods=[], withdrawal_strategies=[], customer_view=[], journey=journey, return_tables=tables)
class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
Thread(target=server.serve_forever, daemon=True).start()
def route_official(route):
    action = parse_qs(urlparse(route.request.url).query).get('action', [''])[0]
    data = {'bootstrap': bootstrap, 'content': {k:v for k,v in bootstrap.items() if k != 'return_tables'}, 'returns': tables, 'version': {}}.get(action, {})
    route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'data': data}))
def images(page, selector):
    return page.locator(selector).evaluate_all('(nodes) => nodes.map(n => n.getAttribute("src"))')
def check_page(page, number):
    assert page.locator('.eyebrow').first.inner_text().startswith(f'P{number}'), page.locator('.eyebrow').first.inner_text()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
def click(page, action):
    page.locator(f'[data-action="{action}"]').click()
try:
 with sync_playwright() as pw:
  executable = os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if os.path.exists('/usr/bin/chromium') else None)
  browser = pw.chromium.launch(executable_path=executable, args=['--no-sandbox'])
  for width, height in [(320,800),(390,844),(412,914),(768,768),(360,800),(834,1194),(1194,834),(1800,1200)]:
   ctx = browser.new_context(viewport={'width':width,'height':height}, service_workers='block')
   page = ctx.new_page(); errors=[]
   page.on('pageerror', lambda e: errors.append(str(e)))
   page.route('**/exec?*', route_official)
   page.goto(f'http://127.0.0.1:{server.server_port}/')
   check_page(page,1)
   assert page.locator('#page-title').inner_text() == '你理想中的未來係邊種？'
   cards = page.locator('[data-action="toggle-lifestyle"]')
   assert cards.count()==4
   assert cards.locator('strong').all_inner_texts()==['享受生活','自由自主','實現夢想','提升生活質素']
   for key in ('work','family','future'):
    page.locator(f'[data-action="toggle-lifestyle"][data-value="{key}"]').click()
   selected=images(page,'[data-action="toggle-lifestyle"][aria-pressed="true"] img')
   assert len(selected)==3 and len(set(selected))==3
   click(page,'continue-lifestyle');check_page(page,2)
   assert images(page,'.context-card img') == selected
   assert '工作變成選擇' in page.locator('.flow-body').inner_text()
   click(page,'back');assert images(page,'[data-action="toggle-lifestyle"][aria-pressed="true"] img') == selected
   click(page,'continue-lifestyle');click(page,'continue-mindset');check_page(page,3)
   assert page.locator('#page-title').inner_text()=='而家用緊邊啲方法，去實現你理想中的未來？'
   for key in ('cash','fixed_deposit','market'):
    page.locator(f'[data-action="toggle-unified-tool"][data-value="{key}"]').click()
   click(page,'continue-unified-tools');check_page(page,4)
   assert images(page,'.bridge-images img')==selected
   assert '銀行存款' in page.locator('.bridge-tools').inner_text()
   page.locator('[data-action="select-confidence"][data-value="uncertain"]').click()
   click(page,'continue-unified-purpose');check_page(page,5)
   for selector,value in [('#customer-age','40'),('[data-field="targetAge"]','55'),('[data-field="targetMonthly"]','30000'),('[data-field="targetCapital"]','2000000')]: page.locator(selector).fill(value)
   click(page,'continue-gap');check_page(page,6)
   for label in ('銀行存款','定期存款','股票／ETF'): assert label in page.locator('.flow-body').inner_text()
   click(page,'continue-concerns');check_page(page,7)
   page.locator('#annual-contribution').fill('50000');page.locator('#existing-deposit').fill('200000')
   assert 'HK$ 950,000' in page.locator('[data-target-age-outcome]').inner_text()
   click(page,'next');check_page(page,8)
   assert page.locator('.p4-simple-outcome strong').all_inner_texts()==['HK$ 950,000','HK$ 1,037,500']
   click(page,'next');check_page(page,9)
   groups=page.locator('.strategy-comparison section')
   assert groups.count()==2 and groups.nth(0).locator('h2').inner_text()=='自動滾存' and groups.nth(1).locator('h2').inner_text()=='被動收入'
   assert groups.nth(0).bounding_box()['x'] < groups.nth(1).bounding_box()['x']
   comparison=page.locator('.gap-comparison');assert '你預期想要的效果' in comparison.inner_text() and 'HK$ 2,000,000' in comparison.inner_text()
   bars=comparison.locator('.outcome-card');assert bars.count()==2
   assert '只放銀行' in bars.nth(0).inner_text() and 'HK$ 950,000' in bars.nth(0).inner_text() and 'HK$ 1,050,000' in bars.nth(0).inner_text()
   assert '銀行＋ Saving Plan' in bars.nth(1).inner_text() and 'HK$ 1,037,500' in bars.nth(1).inner_text() and 'HK$ 962,500' in bars.nth(1).inner_text()
   assert bars.locator('.gap-track').count()==2
   page.locator('#header-expand').click() if page.locator('.app-header').evaluate('(e)=>e.classList.contains("is-collapsed")') else None
   page.locator('.header-menu').evaluate('(e)=>e.open=true');page.locator('#customer-view-button').click()
   assert images(page,'.summary-lifestyles img')==selected
   assert 'HK$ 2,000,000' in page.locator('.customer-personal').inner_text()
   if width==390:
    with page.expect_download() as downloaded: click(page,'poster-save')
    with open(downloaded.value.path(),'rb') as picture: assert picture.read(8)==b'\x89PNG\r\n\x1a\n'
    Path('artifacts').mkdir(exist_ok=True);downloaded.value.save_as('artifacts/poster-synthetic.png')
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   assert not errors, errors
   ctx.close()
  browser.close()
finally: server.shutdown()
print('V1.15 P01–P09 synthetic journey passed on eight viewport sizes')
