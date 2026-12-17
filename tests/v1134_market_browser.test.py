"""The unified journey hides charts; the separate market experience remains available."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import os

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        executable = os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if os.path.exists('/usr/bin/chromium') else None)
        browser = pw.chromium.launch(executable_path=executable, args=['--no-sandbox'])
        page = browser.new_page()
        page.route('**/exec?*', lambda route: route.fulfill(status=200,content_type='application/json',body='{"ok":true,"data":{}}'))
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.evaluate("""async () => {
          const {render}=await import('/src/views.js');
          const {createState}=await import('/src/state.js');
          const state=createState();
          state.pageId='S2_MARKET';state.session.scenario='scenario2';
          state.session.investmentTools=['stock'];state.session.marketHistorySeries='hsi';
          const app=document.createElement('div');app.id='legacy-market-test';document.body.append(app);
          render(app,state,{flow:[],page_content:[]});
        }""")
        assert page.locator('#legacy-market-test .market-path').count() == 1
        assert page.locator('#legacy-market-test [data-market-simulator]').count() == 1
        browser.close()
finally:
    server.shutdown()
print('Separate market chart remains available')
