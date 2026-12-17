"""Responsive comparison layout using the checked-in official calculation fixture."""
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        if self.path == '/layout-test':
            body = b'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"></head><body><main class="ava-front" id="app"></main></body></html>'
            self.send_response(200); self.send_header('Content-Type','text/html'); self.end_headers(); self.wfile.write(body)
        else:
            super().do_GET()

server = ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--no-sandbox'])
        for width,height in [(390,844),(768,1024),(834,1194),(1194,834)]:
            page = browser.new_page(viewport={'width':width,'height':height})
            page.goto(f'http://127.0.0.1:{server.server_port}/layout-test')
            page.evaluate("""async () => {
              const {render}=await import('/src/views.js');
              const {createState}=await import('/src/state.js');
              const {normalize}=await import('/src/data.js');
              const e=await (await fetch('/research/evidence/official-return-audit-2026-10-01.json')).json();
              const official=normalize({data:{return_tables:e.return_tables,withdrawal_strategies:e.withdrawal_strategies}});
              official.flow=[{page_id:'P7',title:'結合新增方法帶來的效果',subtitle:''}];
              const state=createState({currentAge:40});
              state.session.scenario='unified';state.pageId='P7';state.history=['P5'];
              render(document.querySelector('#app'),state,official);
            }""")
            assert page.locator('.unified-comparison .strategy-grid button').count() == 5
            assert page.locator('.ava-main-card .comparison-back [data-action=back]').count() == 1
            assert page.locator('.page-control-row').count() == 0
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            auto = page.locator('.strategy-comparison > section').first.bounding_box()
            passive = page.locator('.strategy-comparison > section').nth(1).bounding_box()
            assert passive['y'] >= auto['y'] + auto['height'] - 1
            rail = page.locator('.unified-comparison .timeline-rail')
            rail.evaluate('(e)=>{e.scrollLeft=e.scrollWidth}')
            page.wait_for_timeout(150)
            assert rail.evaluate('(e)=>{const a=e.lastElementChild.getBoundingClientRect(),b=e.getBoundingClientRect();return a.right<=b.right+1}')
            back = page.locator('.comparison-back').bounding_box()
            card = page.locator('.ava-main-card').bounding_box()
            assert back['x'] >= card['x'] and back['y']+back['height'] <= card['y']+card['height']+1
            page.close()
        browser.close()
finally:
    server.shutdown()
