"""Unified customer flow against synthetic official rows and verified market data."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlparse
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os
flow = [dict(page_id=f'P{n}', order=n, title=f'P{n}', enabled=True) for n in range(1,8)]
tables = {'自動滾存':[dict(policy_year=y,multiplier=1.2+y/100) for y in [8,13,14,15]]}
bootstrap = dict(flow=flow,page_content=[],routing=[],current_methods=[],withdrawal_strategies=[],return_tables=tables)
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
def route_official(route):
    action=parse_qs(urlparse(route.request.url).query).get('action',[''])[0]
    data={'bootstrap':bootstrap,'content':{k:bootstrap[k] for k in ['flow','page_content','routing','current_methods','withdrawal_strategies']},'returns':tables,'version':{}}.get(action,{})
    route.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'data':data}))
try:
 with sync_playwright() as pw:
  executable=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if os.path.exists('/usr/bin/chromium') else None)
  browser=pw.chromium.launch(executable_path=executable,args=['--no-sandbox'])
  for width,height in [(320,800),(390,844),(412,914),(768,768),(360,800),(834,1194),(1194,834),(1800,1200)]:
   ctx=browser.new_context(viewport={'width':width,'height':height},service_workers='block'); page=ctx.new_page(); errors=[]
   page.on('pageerror',lambda e:errors.append(str(e))); page.route('**/exec?*',route_official); page.goto(f'http://127.0.0.1:{server.server_port}/')
   assert page.locator('.app-header').evaluate('(e)=>e.classList.contains("is-collapsed")')
   assert page.locator('#header-expand').get_attribute('aria-expanded')=='false'
   assert page.locator('#page-title').inner_text() == '你想要的未來生活'
   assert page.locator('.eyebrow').inner_text().startswith('P1')
   life=page.locator('[data-action="toggle-lifestyle"]'); assert life.count()==4
   assert life.locator('strong').all_inner_texts()==['享受生活','自由自主','實現夢想','提升生活質素']
   for i in range(4): life.nth(i).click()
   life.nth(0).click(); assert page.locator('[data-action="toggle-lifestyle"][aria-pressed="true"]').count()==3
   page.locator('[data-action="continue-lifestyle"]').click()
   assert page.locator('[data-action="toggle-mindset"]').count()==0
   assert '自由自主' in page.locator('.flow-body').inner_text()
   assert page.locator('.context-card img').count()==3
   assert '工作變成選擇' in page.locator('.flow-body').inner_text()
   assert page.locator('[data-journey-content="v142-p02-work"]').count()==1
   if width == 390:
    page.locator('#header-expand').click(); page.locator('.header-menu').evaluate('(e)=>e.open=true'); page.locator('#edit-toggle').click(); page.locator('.edit-panel details summary').click()
    assert page.locator('[data-edit-card^="v142-p02-"][data-edit-part="headline"]').count()==4
    page.locator('[data-action="save-override"]').click()
   page.locator('[data-action="back"]').click(); assert page.locator('[data-action="toggle-lifestyle"][aria-pressed="true"]').count()==3
   page.locator('[data-action="continue-lifestyle"]').click(); page.locator('[data-action="continue-mindset"]').click()
   assert page.locator('#page-title').inner_text() == '平時多出嚟嘅錢，你通常會點安排？'
   assert page.locator('[data-action="toggle-unified-tool"]').count()==4
   page.locator('[data-value="cash"]').click(); page.locator('[data-value="fixed_deposit"]').click(); page.locator('[data-value="market"]').click()
   assert page.locator('[data-action="toggle-unified-tool"][aria-pressed="true"]').count()==3
   page.locator('[data-action="continue-unified-tools"]').click()
   assert page.locator('[data-action="select-unified-purpose"]').count()==0
   assert page.locator('.bridge-images img').count()==3
   assert '銀行存款' in page.locator('.bridge-tools').inner_text()
   page.locator('[data-action="continue-unified-purpose"]').click()
   page.locator('[data-action="back"]').click(); assert page.locator('.bridge-images img').count()==3
   page.locator('[data-action="continue-unified-purpose"]').click()
   assert page.locator('#page-title').inner_text() == '你有冇諗過以下情況？'
   assert page.locator('[data-action="continue-concerns"]').is_enabled()
   assert page.locator('[data-concerns-guide]').count()==1
   assert page.locator('[data-action="toggle-concern"]').count()==0
   if width == 390:
    page.locator('#header-expand').click() if page.locator('.app-header').evaluate('(e)=>e.classList.contains("is-collapsed")') else None; page.locator('.header-menu').evaluate('(e)=>e.open=true'); page.locator('#edit-toggle').click(); page.locator('.edit-panel details summary').click()
    page.locator('[data-edit-card="v141-question-guide"][data-edit-part="headline"]').fill('自訂引導文字')
    page.locator('[data-action="save-override"]').click()
    assert '自訂引導文字' in page.locator('.flow-body').inner_text()
   page.locator('[data-action="continue-concerns"]').click()
   page.locator('[data-action="back"]').click(); assert page.locator('[data-concerns-guide]').count()==1
   page.locator('[data-action="continue-concerns"]').click()
   assert page.locator('#page-title').inner_text() == '你對未來有什麼期望？'
   assert page.locator('[data-field="existingMonthly"]').count()==0
   page.locator('[data-field="targetMonthly"]').fill('30000')
   page.locator('[data-field="targetCapital"]').fill('2000000')
   page.locator('[data-field="targetAge"]').fill('55'); page.locator('#customer-age').fill('40')
   if width == 390:
    page.locator('#header-expand').click() if page.locator('.app-header').evaluate('(e)=>e.classList.contains("is-collapsed")') else None; page.locator('.header-menu').evaluate('(e)=>e.open=true'); page.locator('#edit-toggle').click(); page.locator('.edit-panel details summary').click()
    page.locator('[data-edit-card="gap-target"][data-edit-part="headline"]').fill('自訂期望收入')
    page.locator('[data-action="save-override"]').click()
    assert page.locator('[data-gap-content="gap-target"]').inner_text() == '自訂期望收入'
    page.locator('[data-action="back"]').click(); page.locator('[data-action="continue-concerns"]').click()
    assert page.locator('[data-field="targetCapital"]').input_value() == '2,000,000'
   page.locator('[data-action="continue-gap"]').click()
   assert page.locator('#page-title').inner_text() == '現有安排可以帶你去到邊？'
   for key in ['fixed_deposit','market']: assert page.locator(f'details[data-optional="{key}"]').evaluate('(e)=>e.open')
   for instrument in ['hsi','tracker2800','spy']:
    page.locator(f'[data-action="select-market-history-series"][data-value="{instrument}"]').click()
    assert page.locator('.market-point').count()==10
    assert '2025-12-31' in page.locator('.history-disclosure').inner_text()
   page.locator('[data-action="select-market-history-series"][data-value="qqq"]').click()
   assert 'QQQ 歷史資料暫未取得' in page.locator('[data-market-simulator]').inner_text()
   page.locator('[data-action="select-market-history-series"][data-value="spy"]').click()
   assert page.locator('.market-path').is_visible(); assert page.locator('[data-action="select-market-history-series"]').count()==4
   page.locator('#annual-contribution').fill('50000'); page.locator('#existing-deposit').fill('200000')
   assert page.locator('[data-target-age-outcome] .outcome-card').count()==4
   assert '55 歲時的效果' in page.locator('[data-target-age-outcome]').inner_text()
   page.locator('[data-holding-field="principal"]').first.fill('300000'); page.locator('[data-holding-field="termYears"]').first.fill('2'); page.locator('[data-holding-field="annualRate"]').first.fill('3')
   assert 'HK$ 318,270' in page.locator('[data-target-age-outcome]').inner_text()
   page.locator('[data-action="add-holding"]').click(); assert page.locator('[data-holding-field="principal"]').count()==2
   assert page.locator('details[data-optional="market"]').evaluate('(e)=>e.open')
   page.locator('details[data-optional="market-simulator"] summary').click(); page.locator('[data-market-principal]').fill('100000')
   assert '歷史模擬結果' in page.locator('[data-market-result]').inner_text()
   page.locator('[data-market-end]').select_option('2023'); assert '2023' in page.locator('[data-market-result]').inner_text()
   assert page.locator('[data-action="market-view-period"]').get_attribute('aria-pressed')=='true'
   assert page.locator('.market-point').count()==8
   page.locator('.market-path').hover(position={'x':10,'y':40})
   assert page.locator('[data-market-tooltip]').is_visible()
   assert page.locator('[data-crosshair]').evaluate('(e)=>!e.hasAttribute("hidden")')
   assert 'SPY' in page.locator('[data-market-tooltip]').inner_text()
   page.locator('[data-action="market-view-full"]').click()
   assert page.locator('.market-point').count()==10 and page.locator('[data-market-end]').input_value()=='2023'
   page.locator('[data-action="market-view-period"]').click()
   assert page.locator('.market-point').count()==8
   page.locator('[data-action="select-market-history-series"][data-value="spy"]').click(); assert page.locator('details[data-optional="market-simulator"]').evaluate('(e)=>e.open')
   assert page.locator('[data-market-principal]').input_value()=='100,000'
   page.locator('details[data-optional="fixed_deposit"] > summary').click(); page.locator('details[data-optional="market"] > summary').click()
   page.locator('details[data-optional="fixed_deposit"] > summary').click(); assert page.locator('[data-holding-field="principal"]').first.input_value()=='300,000'
   page.locator('[data-action="next"]').click(); assert page.locator('#page-title').inner_text()=='可以怎樣安排資金？'
   assert page.locator('#comparison-time-rail').count()==1; story=page.locator('[data-p4-design="unified"]')
   assert story.locator('.p4-colored-bar').count()==2; assert story.locator('.p4-bar-title strong:nth-child(2)').all_inner_texts()==['HK$ 750,000','HK$ 750,000']
   fixed=story.locator('[data-optional="comparison-fixed"]'); market=story.locator('[data-optional="comparison-market"]')
   assert not fixed.evaluate('(e)=>e.open') and not market.evaluate('(e)=>e.open')
   fixed.locator('summary').click(); assert fixed.evaluate('(e)=>e.open') and not market.evaluate('(e)=>e.open')
   market.locator('summary').click(); assert market.evaluate('(e)=>e.open')
   assert '☁️ 今期定期到期後' in story.inner_text() and '☁️ 市場冇水晶球' in story.inner_text()
   assert story.locator('.p4-simple-outcome strong').all_inner_texts()==['HK$ 950,000','HK$ 1,037,500']
   page.locator('#comparison-time-rail [data-value="8"]').click(); assert story.locator('.p4-bar-title strong:nth-child(2)').all_inner_texts()==['HK$ 400,000','HK$ 400,000']
   assert story.locator('.p4-simple-outcome strong').all_inner_texts()==['HK$ 600,000','HK$ 670,000']
   page.locator('[data-action="back"]').click(); assert page.locator('details[data-optional="fixed_deposit"]').evaluate('(e)=>e.open'); assert not page.locator('details[data-optional="market"]').evaluate('(e)=>e.open')
   page.locator('#annual-contribution').fill('100000')
   page.locator('[data-action="next"]').click(); page.locator('[data-action="next"]').click()
   premium=page.locator('[data-phase-annual="1"]'); assert premium.input_value()=='100,000'
   premium.fill('60000'); assert premium.input_value()=='60,000'
   assert page.locator('[data-phase-total="1"]').inner_text()=='HK$ 300,000'
   page.locator('[data-action="add-saving-phase"]').click()
   assert page.locator('[data-phase-annual="2"]').input_value()=='100,000'
   page.locator('[data-phase-annual="2"]').fill('40000')
   assert page.locator('[data-phase-total="2"]').inner_text()=='HK$ 200,000'
   page.locator('[data-action="next"]').click()
   page.locator('#accumulation-time-rail [data-value="15"]').click()
   assert 'HK$ 500,000' in page.locator('.anchor-metric').inner_text()
   assert 'HK$ 405,000' in page.locator('.result-card').inner_text()
   page.locator('[data-action="back"]').click()
   assert page.locator('[data-phase-annual="1"]').input_value()=='60,000'
   assert page.locator('[data-phase-annual="2"]').input_value()=='40,000'
   page.locator('[data-action="back"]').click()
   assert '每年新增儲蓄 HK$ 100,000' in page.locator('.p4-common-principal').inner_text()
   page.locator('[data-action="back"]').click(); assert page.locator('#annual-contribution').input_value()=='100,000'
   page.locator('[data-action="next"]').click(); page.locator('[data-action="next"]').click()
   assert page.locator('[data-phase-annual="1"]').input_value()=='60,000'
   assert page.locator('[data-phase-annual="2"]').input_value()=='40,000'
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'); assert not errors,errors
   page.locator('#header-expand').click() if page.locator('.app-header').evaluate('(e)=>e.classList.contains("is-collapsed")') else None; page.locator('.header-menu').evaluate('(e)=>e.open=true'); page.locator('#customer-view-button').click()
   assert page.locator('.customer-personal').inner_text().find('HK$ 2,000,000') >= 0
   assert page.locator('.customer-personal').inner_text().find('HK$ 30,000') >= 0
   assert page.locator('.summary-lifestyles img').count()==3
   assert page.locator('.customer-poster-outcome .outcome-card').count()==4
   assert page.locator('[data-action="print"]').is_visible()
   if width == 390:
    with page.expect_download() as downloaded: page.locator('[data-action="poster-save"]').click()
    download=downloaded.value; assert download.suggested_filename=='AVA-Saving-Poster.png'
    with open(download.path(),'rb') as picture: assert picture.read(8)==b'\x89PNG\r\n\x1a\n'
    Path('artifacts').mkdir(exist_ok=True); download.save_as('artifacts/poster-synthetic.png')
    page.screenshot(path='artifacts/customer-screen-mobile.png',full_page=True)
    page.evaluate('() => { navigator.canShare = () => true; navigator.share = async data => { window.__posterShared = data.files[0].type; }; }')
    page.locator('[data-action="poster-share"]').click(); page.wait_for_function("window.__posterShared === 'image/png'")
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   ctx.close()
  ctx=browser.new_context(viewport={'width':390,'height':844},service_workers='block'); page=ctx.new_page(); page.route('**/exec?*',route_official)
  page.add_init_script('localStorage.setItem("ava-saving-user-overrides-v1", JSON.stringify({pages:{P1:{title:"自訂標題"}},cards:{"unified-p1-cash":{headline:"自訂銀行"}}}))')
  page.goto(f'http://127.0.0.1:{server.server_port}/'); page.locator('[data-action="continue-lifestyle"]').click(); page.locator('[data-action="continue-mindset"]').click(); assert page.locator('#page-title').inner_text()=='自訂標題'; assert page.locator('[data-value="cash"] strong').inner_text()=='自訂銀行'
  page.locator('[data-value="cash"]').click(); page.locator('[data-action="continue-unified-tools"]').click(); page.locator('[data-action="continue-unified-purpose"]').click(); page.locator('[data-action="continue-concerns"]').click(); page.locator('#customer-age').fill('40'); page.locator('[data-action="continue-gap"]').click()
  assert page.locator('details[data-optional="fixed_deposit"]').count()==0; assert page.locator('details[data-optional="market"]').count()==0
  page.locator('#annual-contribution').fill('50000'); page.locator('#existing-deposit').fill('200000')
  assert page.locator('details[data-optional="fixed_deposit"]').count()==0
  assert page.locator('details[data-optional="market"]').count()==0
  page.locator('[data-action="next"]').click()
  story=page.locator('[data-p4-design="unified"]')
  assert story.locator('.p4-colored-bar').count()==2
  assert story.locator('.resource-card').count()==0
  assert story.get_by_role('heading',name='你現有嘅工具，繼續各自發揮作用').count()==0
  assert '今期定期到期後' not in story.inner_text()
  assert '市場冇水晶球' not in story.inner_text()
  assert page.locator('.p4-common-principal strong').inner_text()=='HK$ 200,000'
  page.locator('[data-action="next"]').click()
  premium=page.locator('[data-phase-annual="1"]'); assert premium.input_value()=='50,000'
  premium.fill('80000'); assert premium.input_value()=='80,000'
  assert page.locator('[data-phase-total="1"]').inner_text()=='HK$ 400,000'
  page.locator('[data-action="next"]').click(); assert 'HK$ 400,000' in page.locator('.anchor-metric').inner_text()
  page.locator('[data-action="back"]').click(); assert page.locator('[data-phase-annual="1"]').input_value()=='80,000'
  page.locator('[data-action="back"]').click(); page.locator('[data-action="back"]').click(); assert page.locator('#annual-contribution').input_value()=='50,000'
  page.locator('[data-action="next"]').click(); page.locator('[data-action="next"]').click(); assert page.locator('[data-phase-annual="1"]').input_value()=='80,000'
  for step in ['P10','P11']:
   page.locator('[data-action="next"]').click()
   assert page.locator('.eyebrow').inner_text().startswith(step)
  ctx.close(); browser.close()
finally: server.shutdown()
print('Unified flow passed on eight viewport sizes')
