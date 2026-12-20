"""V1.17 customer journey, using the checked-in Sheet mapping and isolated data."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright
import csv, json, os

def read_csv(path):
    with open(path, encoding='utf-8', newline='') as source:
        return list(csv.DictReader(source))

journey = read_csv('docs/v1170/journey.csv')
for row in journey:
    row['enabled'] = row['enabled'].upper() == 'TRUE'
    row['page_number'] = int(row['page_number'])
    row['sort_order'] = int(row['sort_order'])
pages = [r for r in journey if r['record_id'].startswith('page')]
flow = [dict(page_id=r['page_id'], order=i+1, title=r['subject'], subtitle=r['content'], enabled=True) for i,r in enumerate(pages)]
content = read_csv('docs/v1160/page-content-changes.csv')
for row in content:
    row['enabled'] = True
tables = {'自動滾存': [dict(policy_year=y, multiplier=1.2+y/100) for y in range(8, 41)]}
tables['8年領取'] = [dict(policy_year=y, multiplier=1.1+y/100, withdrawal_rate=.07) for y in range(8, 41)]
strategies = [dict(strategy_code='withdraw7_from8', start_year=8, withdraw_rate=.07, sheet_name='8年領取', enabled=True)]
bootstrap = dict(flow=flow, page_content=content, routing=[], current_methods=[], withdrawal_strategies=strategies, customer_view=[], journey=journey, return_tables=tables)

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
Thread(target=server.serve_forever, daemon=True).start()

def official(route):
    action = parse_qs(urlparse(route.request.url).query).get('action', [''])[0]
    data = {'bootstrap':bootstrap, 'content':bootstrap, 'returns':tables, 'version':{}}.get(action,{})
    route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok':True,'data':data}))

def click(page, action):
    page.locator(f'[data-action="{action}"]').click()

def check(page, step, tablet):
    assert page.locator('.eyebrow').first.inner_text().startswith(f'P{step}')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    if tablet and step not in (1, 2, 4):
        size = page.locator('.ava-front').evaluate('(e)=>({scroll:e.scrollHeight,height:e.clientHeight})')
        if size['scroll'] > size['height'] + 2:
            print(page.evaluate('''() => Object.fromEntries(['.ava-front','.front-wrap','.ava-main-card','.flow-context','.flow-body','.context-grid','.context-card','.actions'].map(s=>{let e=document.querySelector(s);return [s,e ? [e.getBoundingClientRect().height,getComputedStyle(e).display,getComputedStyle(e).minHeight] : null]}))'''))
        assert size['scroll'] <= size['height'] + 2, (step, size)
        button = page.locator('.flow-body .actions button').last.bounding_box()
        assert button and button['y'] + button['height'] <= page.viewport_size['height'] + 1, (step,button)

try:
    with sync_playwright() as pw:
        executable = os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if os.path.exists('/usr/bin/chromium') else None)
        browser = pw.chromium.launch(executable_path=executable, args=['--no-sandbox'])
        for width,height in [(390,844),(768,768),(834,1194),(862,720),(1194,834)]:
            tablet = width >= 700
            ctx = browser.new_context(viewport={'width':width,'height':height}, service_workers='block')
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.route('**/exec?*', official)
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            page.locator('[data-action="toggle-lifestyle"]').first.wait_for()
            assert not page.locator('#app-header').is_visible()
            assert not page.locator('#return-ava').is_visible()
            page.locator('#header-expand').click()
            assert page.locator('.brand-mark').inner_text() == 'S'
            assert page.locator('#return-ava').is_visible()
            assert page.locator('#edit-toggle').is_visible()
            page.locator('#header-expand').click()
            check(page,1,tablet)
            if tablet:
                bounds = page.evaluate("""() => [...document.querySelectorAll('.lifestyle-card, [data-action="continue-lifestyle"]')].map(e=>{const r=e.getBoundingClientRect();return [r.top,r.bottom,innerHeight]})""")
                assert len(bounds) == 5 and all(top>=0 and bottom<=height for top,bottom,height in bounds), (width,height,bounds)
                assert page.locator('.ava-front').evaluate('(e)=>e.scrollTop') == 0
            # One and two pictures must fit with both navigation buttons without scrolling.
            for key in ('enjoy','work'):
                page.locator(f'[data-action="toggle-lifestyle"][data-value="{key}"]').click()
                click(page,'continue-lifestyle')
                page.locator('.context-card img').first.wait_for()
                assert page.locator('.context-card').count() == (1 if key == 'enjoy' else 2)
                bounds = page.evaluate("""() => [...document.querySelectorAll('.context-card img, .journey-actions [data-action="back"], .journey-actions [data-action="continue-mindset"]')].map(e=>{const r=e.getBoundingClientRect();return [e.tagName,r.top,r.bottom,innerHeight]})""")
                assert all(top>=0 and bottom<=height for _,top,bottom,height in bounds), (width,height,key,bounds)
                assert page.locator('.ava-front').evaluate('(e)=>e.scrollTop') == 0
                click(page,'back')
            for key in ('enjoy','work'):
                page.locator(f'[data-action="toggle-lifestyle"][data-value="{key}"]').click()
            for key in ('enjoy','work','family','future'):
                page.locator(f'[data-action="toggle-lifestyle"][data-value="{key}"]').click()
            images = page.locator('[data-action="toggle-lifestyle"][aria-pressed="true"] img').evaluate_all('(a)=>a.map(x=>x.getAttribute("src"))')
            assert len(images)==4
            assert page.locator('.lifestyle-split-image').count()==0
            page.wait_for_function("Array.from(document.querySelectorAll('.lifestyle-card img')).every(i => i.complete && i.naturalWidth === 1600 && i.naturalHeight === 800)")
            click(page,'continue-lifestyle'); check(page,2,tablet)
            assert page.locator('.context-card img').evaluate_all('(a)=>a.map(x=>x.getAttribute("src"))') == images
            click(page,'continue-mindset'); check(page,3,tablet)
            for key in ('cash','fixed_deposit','market','saving_plan'):
                page.locator(f'[data-action="toggle-unified-tool"][data-value="{key}"]').click()
            click(page,'continue-unified-tools'); check(page,4,tablet)
            click(page,'continue-unified-purpose'); check(page,5,tablet)
            assert page.locator('.journey-guide').inner_text() == '你認為理想財富需要靠時間慢慢累積，還是希望一夜之間達成或接近目標？'
            for selector,value in [('#customer-age','40'),('[data-field="targetAge"]','55'),('[data-field="targetMonthly"]','30000'),('[data-field="targetCapital"]','2000000')]:
                page.locator(selector).fill(value)
            click(page,'continue-gap'); assert page.locator('.eyebrow').first.inner_text().startswith('P7')
            assert '平衡穩定性' in page.locator('.journey-guide').inner_text()
            page.locator('#annual-contribution').fill('50000')
            page.locator('#existing-deposit').fill('200000')
            assert 'HK$ 950,000' in page.locator('[data-target-age-outcome]').inner_text()
            assert page.locator('[data-market-chart]').count()==0
            assert page.locator('details.unified-optional').count()==0
            page.locator('[data-holding-field="principal"]').first.fill('100000')
            page.locator('[data-holding-field="termYears"]').first.fill('2')
            page.locator('[data-holding-field="annualRate"]').first.fill('3')
            assert page.locator('[data-field="inflationRate"], [data-real-value]').count()==0
            click(page,'next')
            selected=page.locator('#comparison-time-rail [aria-selected="true"]')
            assert selected.inner_text().startswith('55歲'), selected.inner_text()
            assert selected.evaluate('(e)=>{const a=e.getBoundingClientRect(), b=e.parentElement.getBoundingClientRect();return a.left>=b.left-2 && a.right<=b.right+2}')
            page.locator('#comparison-time-rail [data-value="10"]').click()
            assert page.locator('#comparison-time-rail [aria-selected="true"]').inner_text().startswith('50歲')
            click(page,'next')
            assert page.locator('#page-title').inner_text()=='了解具體運作'
            assert page.locator('[data-saving-phase]').count()==1
            click(page,'next')
            assert page.locator('[data-journey-step="10"]').count()==1
            assert page.locator('[data-action="comparison-mode"][data-value="auto"]').get_attribute('aria-pressed') == 'true'
            assert page.locator('[data-action="customer-view"]').count() == 0
            page.locator('[data-action="comparison-mode"][data-value="income"]').click()
            income=page.locator('[data-comparison-panel="income"]')
            goal=page.locator('[data-comparison-panel="goal"]')
            assert page.locator('[data-comparison-panel="inflation"]').count()==0
            assert page.locator('[data-return-details="income"]').count()==1
            page.locator('[data-return-details="income"] summary').click()
            assert page.get_by_text('每年可領取', exact=True).last.is_visible()
            assert income.get_attribute('open') is not None
            assert income.locator('.goal-bar').count() == 1
            goal.locator('summary').click()
            assert income.get_attribute('open') is None
            assert goal.get_by_text('銀行未提取收入', exact=False).is_visible()
            page.locator('[data-action="comparison-mode"][data-value="auto"]').click()
            assert not page.locator('.income-comparison').count()
            click(page,'next')
            assert page.locator('[data-journey-step="11"]').count()==1
            assert 'Saving Plan 複息戶口' in page.locator('#page-title').inner_text()
            click(page,'next')
            assert page.locator('[data-journey-step="12"]').count()==1
            click(page,'add-saving-phase')
            click(page,'add-saving-phase')
            assert page.locator('[data-saving-phase]').count()==3
            assert page.get_by_text('由 45 歲至 50 歲').is_visible()
            assert page.get_by_text('由 50 歲至 55 歲').is_visible()
            click(page,'next')
            assert page.locator('[data-journey-step="13"]').count()==1
            assert page.locator('.part-comparison').count()==3
            assert page.locator('[data-action="comparison-mode"][data-value="auto"]').get_attribute('aria-pressed') == 'true'
            assert page.locator('[data-action="customer-view"]').count() == 1
            page.locator('[data-action="comparison-mode"][data-value="income"]').click()
            assert page.locator('[data-action="part-strategy"]').count()==3
            assert page.locator('[data-comparison-panel="income"]').get_attribute('open') is not None
            assert page.get_by_text('累積領取', exact=False).first.is_visible()
            page.locator('[data-action="part-year"][data-part="1"]').first.click()
            assert page.locator('[data-action="part-year"][data-part="1"][aria-pressed="true"]').count()==1
            page.locator('[data-action="customer-view"]').click()
            assert page.get_by_text('選擇客戶頁時間點').is_visible()
            picks=page.locator('[data-action="pick-summary-year"]')
            assert picks.count() >= 4
            assert page.locator('[data-action="pick-summary-year"][aria-pressed="true"]').count() <= 4
            page.locator('[data-action="pick-summary-year"][aria-pressed="true"]').first.click()
            selected=page.locator('[data-action="pick-summary-year"][aria-pressed="true"]').evaluate_all('(els)=>els.map(e=>e.dataset.value)')
            click(page,'confirm-summary-picker')
            assert page.get_by_text('客人現有安排').is_visible()
            assert page.locator('.summary-bank-card').count() == 1
            assert page.locator('.summary-bank-card .summary-bank-row').count() == 4
            assert page.locator('.summary-bank-difference').is_visible()
            cards=page.locator('.summary-comparison-grid > .outcome-card').evaluate_all('(els)=>els.map(e=>e.className)')
            assert 'summary-bank-card' in cards[1]
            assert 'summary-contribution-card' in cards[2]
            assert 'summary-withdrawal-card' in cards[5]
            assert page.locator('[data-action="summary-year"]').evaluate_all('(els)=>els.map(e=>e.dataset.value)') == selected
            assert not page.locator('[data-action="poster-pdf"]').count()
            assert not page.get_by_text('邁向目標的可能性').count()
            assert not errors, errors
            ctx.close()
        # The actual service worker must cache the split assets for offline reload.
        offline = browser.new_context(viewport={'width':834,'height':1194})
        page = offline.new_page()
        page.route('**/exec?*', official)
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.locator('[data-action="toggle-lifestyle"]').first.wait_for()
        page.evaluate('navigator.serviceWorker.ready')
        page.wait_for_function('navigator.serviceWorker.controller !== null')
        offline.set_offline(True)
        page.reload()
        page.wait_for_function("[...document.querySelectorAll('.lifestyle-card img')].length === 4 && [...document.querySelectorAll('.lifestyle-card img')].every(i=>i.complete && i.naturalWidth>0)")
        offline.close()
        browser.close()
finally:
    server.shutdown()
print('V1.16 journey and header passed on phone, iPad and unfolded viewport sizes')
