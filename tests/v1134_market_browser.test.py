"""Chart QA using the actual read-only GAS monthly rows and isolated app state."""
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from urllib.request import urlopen
from urllib.parse import parse_qs,urlparse
from playwright.sync_api import sync_playwright
import json,os
endpoint='https://script.google.com/macros/s/AKfycbw_tBrwEiGfaZSNBgLwv1eNyjG8KEWj0QeHZZPANh5endIuPfwl8HMT6LujWWqSXZaKRg/exec'
with urlopen(endpoint+'?action=market_history',timeout=60) as r: rows=json.load(r)['data']['rows']
series={k:sorted([x for x in rows if x['instrument_id']==k],key=lambda x:x['observation_date']) for k in ['hsi','tracker2800','spy','qqq']}
assert all(len(v)>=12 for v in series.values())
flow=[dict(page_id=f'P{n}',order=n,title=f'P{n}',enabled=True) for n in range(1,8)]
tables={'自動滾存':[dict(policy_year=y,multiplier=1.2+y/100) for y in [8,13,14,15]]}
bootstrap=dict(flow=flow,page_content=[],routing=[],current_methods=[],withdrawal_strategies=[],return_tables=tables)
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler);Thread(target=server.serve_forever,daemon=True).start()
def route_official(route):
 action=parse_qs(urlparse(route.request.url).query).get('action',[''])[0]
 data={'bootstrap':bootstrap,'content':{k:bootstrap[k] for k in ['flow','page_content','routing','current_methods','withdrawal_strategies']},'returns':tables,'version':{},'market_history':{'rows':rows}}.get(action,{})
 route.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'data':data}))
def navigate(page):
 page.locator('[data-action="continue-lifestyle"]').click();page.locator('[data-action="continue-mindset"]').click()
 page.locator('[data-action="toggle-unified-tool"][data-value="market"]').click();page.locator('[data-action="continue-unified-tools"]').click()
 page.locator('[data-action="continue-unified-purpose"]').click();page.locator('#customer-age').fill('40');page.locator('[data-action="continue-gap"]').click();page.locator('[data-action="continue-concerns"]').click()
 assert page.locator('details[data-optional="market"]').count() == 1, "The customer journey no longer exposes the market chart"
 if not page.locator('details[data-optional="market"]').evaluate('(e)=>e.open'): page.locator('details[data-optional="market"] > summary').click()
 if not page.locator('details[data-optional="market-simulator"]').evaluate('(e)=>e.open'): page.locator('details[data-optional="market-simulator"] > summary').click()
try:
 with sync_playwright() as pw:
  executable=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if os.path.exists('/usr/bin/chromium') else None)
  browser=pw.chromium.launch(executable_path=executable,args=['--no-sandbox'])
  for width,height in [(390,844),(768,768),(834,1194),(1194,834)]:
   ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=True)
   ctx.route('**/exec?*',route_official)
   page=ctx.new_page();page.add_init_script('localStorage.setItem("ava-saving-market-history-v1", '+json.dumps(json.dumps(rows))+')')
   page.goto(f'http://127.0.0.1:{server.server_port}/');navigate(page)
   page.locator('[data-market-principal]').fill('100000')
   for key in series:
    page.locator(f'[data-action="select-market-history-series"][data-value="{key}"]').click()
    data=series[key]; start,end=data[10],data[15]; sd=start['observation_date'];ed=end['observation_date']
    page.locator('[data-market-start]').select_option(sd);page.locator('[data-market-end]').select_option(ed)
    assert page.locator('[data-action="market-view-period"]').get_attribute('aria-pressed')=='true'
    points=page.locator('.market-point'); assert points.count()==6
    assert page.locator('[data-market-start] option:checked').inner_text()==sd[:7]
    chart=page.locator('.market-path');box=chart.bounding_box();chart.tap(position={'x':box['width']*.95,'y':box['height']*.5})
    tip=page.locator('[data-market-tooltip]').inner_text(); closing=float(end['unadjusted_close']); initial=float(start['unadjusted_close'])
    assert ed[:7] in tip and ed not in tip,tip
    assert f'{closing:,.10g}' in tip or format(closing,',') in tip,tip
    assert f'{(closing/initial-1)*100:.2f}%' in tip,tip
    assert page.locator('[data-crosshair]').evaluate('(e)=>!e.hasAttribute("hidden")')
    cdp=ctx.new_cdp_session(page);box=chart.bounding_box(); y=box['y']+box['height']*.55
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':box['x']+box['width']*.15,'y':y}]})
    before=page.locator('[data-crosshair]').get_attribute('x1')
    cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':box['x']+box['width']*.75,'y':y}]})
    after=page.locator('[data-crosshair]').get_attribute('x1')
    cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    assert before!=after, 'horizontal touch drag should move the crosshair'
    cdp.detach()
    expected=round(100000*closing/initial)
    assert f'{expected:,}' in page.locator('[data-market-result]').inner_text()
    page.locator('[data-action="market-view-full"]').click();assert points.count()==len(data)
    assert page.locator('[data-market-start]').input_value()==sd and page.locator('[data-market-end]').input_value()==ed
    page.locator('[data-action="market-view-period"]').click();assert points.count()==6
    page.locator('[data-market-end]').select_option(data[min(180,len(data)-1)]['observation_date']);assert points.count()>100
   assert page.locator('[data-market-chart]').evaluate('(e)=>getComputedStyle(e).touchAction')=='pan-y'
   page.evaluate('navigator.serviceWorker.ready');page.wait_for_function('navigator.serviceWorker.controller !== null')
   ctx.set_offline(True);page.reload();navigate(page)
   assert page.locator('.market-point').count()==len(series['hsi'])
   page.locator('.market-path').tap();assert page.locator('[data-market-tooltip]').is_visible()
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   ctx.close()
  browser.close()
finally:server.shutdown()
print('Four live-data instruments, touch, zoom, values and offline chart passed')
