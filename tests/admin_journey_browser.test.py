"""Exercise the Admin editor locally with synthetic data; no production writes."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import os
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as pw:
        executable=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if os.path.exists('/usr/bin/chromium') else None)
        browser=pw.chromium.launch(executable_path=executable,args=['--no-sandbox'])
        page=browser.new_page()
        page.goto(f'http://127.0.0.1:{server.server_port}/version.json')
        page.evaluate("""async () => {
          const mod=await import('/src/admin.js');
          const app=document.createElement('main'); document.body.replaceChildren(app);
          const data={
            journey:[{record_id:'page01',page_number:1,page_id:'LIFESTYLE',subject:'生活',content:'',condition:'全部',image_ref:'',sort_order:1,next_page:'MINDSET',enabled:true},
            {record_id:'page05',page_number:5,page_id:'GAP',subject:'期望',content:'',condition:'全部',image_ref:'',sort_order:5,next_page:'CONCERNS',enabled:true}],
            page_content:[{content_id:'v142-goal-age',page_id:'GAP',content_type:'text',order:1,headline:'目標年齡',subtext:'',action_key:'',enabled:true}]
          };
          for (const domain of mod.ADMIN_DOMAINS.filter(d=>!data[d])) {
            data[domain]=[Object.fromEntries(mod.ADMIN_FIELD_DEFINITIONS[domain].map(([key,,type])=>
              [key,type==='checkbox' ? true : type==='number' ? 1 : key]))];
          }
          mod.renderAdmin(app,data);
          app.addEventListener('change',e=>{
            if(e.target.matches('[data-admin-journey-page]')) {mod.updateJourneyNavigator(app,e.target.value);mod.openJourneyRecord(app);}
            if(e.target.matches('[data-admin-journey-record]')) mod.openJourneyRecord(app);
          });
          window.readChanges=()=>mod.readChangedAdminPayload(app);
        }""")
        page.locator('[data-admin-journey-page]').select_option('GAP')
        page.locator('[data-admin-panel="journey"] [data-admin-field="subject"]:visible').fill('修改期望')
        page.locator('[data-admin-journey-record]').select_option('page_content:0')
        page.locator('[data-admin-panel="page_content"] [data-admin-field="headline"]:visible').fill('修改年齡')
        page.locator('[data-admin-journey-page]').select_option('LIFESTYLE')
        page.locator('[data-admin-journey-page]').select_option('GAP')
        assert page.locator('[data-admin-panel="journey"] [data-admin-field="subject"]:visible').input_value()=='修改期望'
        changes=page.evaluate('readChanges()')
        assert changes['journey'][1]['subject']=='修改期望'
        assert changes['page_content'][0]['headline']=='修改年齡'
        browser.close()
finally:
    server.shutdown()
print('Admin journey navigation and multi-domain draft retention passed')
