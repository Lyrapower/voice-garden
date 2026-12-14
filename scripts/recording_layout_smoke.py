"""Check saved-record labels and the mobile FPS counter using synthetic WAVs.

Serve the actual Pages bundle in Chromium. This is a focused CSS regression.
Use CHROMIUM_PATH when needed, then python3 scripts/recording_layout_smoke.py --output DIR.
"""
import argparse
from functools import partial
import hashlib
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import threading

from playwright.sync_api import expect, sync_playwright
from postcard_integration_smoke import Handler, ROOT, SEED, TRACK, HEADER_MEASURED

SECOND_RECORD = """async () => {
  const db = await new Promise((ok,no)=>{
    const r=indexedDB.open('voice-garden-memory');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
  });
  const row=await new Promise((ok,no)=>{
    const r=db.transaction('sessions').objectStore('sessions').get('synthetic-layout-1');
    r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
  });
  row.id='synthetic-layout-2';
  row.metadata={...row.metadata,id:row.id,createdAt:'2000-01-02T00:00:00Z'};
  const frames=JSON.parse(row.keyframes);frames.metadata=row.metadata;
  row.keyframes=JSON.stringify(frames);
  await new Promise((ok,no)=>{
    const tx=db.transaction('sessions','readwrite');tx.objectStore('sessions').add(row);
    tx.oncomplete=ok;tx.onerror=()=>no(tx.error);
  });db.close();
}"""
MEASURE = """() => {
  const box=e=>e.getBoundingClientRect().toJSON();
  const controls=['.top-bar','#gui-mount','.bottom-bar','.latency-overlay'].map(selector=>{
    const element=document.querySelector(selector);
    return {selector,display:getComputedStyle(element).display,...box(element)};
  });
  return {controls,cards:[...document.querySelectorAll('.memory-card')].map(element=>{
    const range=document.createRange();range.selectNodeContents(element);
    const rect=element.getBoundingClientRect();
    return {id:element.dataset.id,card:rect.toJSON(),label:range.getBoundingClientRect().toJSON(),
      hit:document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)?.closest('.memory-card')===element};
  })};
}"""


def overlaps(a,b):
    return a['left']<b['right'] and a['right']>b['left'] and a['top']<b['bottom'] and a['bottom']>b['top']


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    output=args.output.resolve();output.mkdir(parents=True,exist_ok=True)
    files=['src/main.ts','src/style.css','src/postcard.ts','scripts/postcard_integration_smoke.py','scripts/recording_layout_smoke.py']
    report={'checks':[], 'synthetic_records_only':True,
      'source_sha256':{name:hashlib.sha256((ROOT/name).read_bytes()).hexdigest() for name in files},
      'bundle_sha256':{str(p.relative_to(ROOT/'dist')):hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted((ROOT/'dist').rglob('*')) if p.is_file()}}
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(ROOT/'dist')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/voice-garden/'
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            report['chromium']=browser.version
            try:
                page=browser.new_page(viewport={'width':320,'height':690},device_scale_factor=1)
                page.set_default_timeout(30000)
                page.set_default_navigation_timeout(60000)
                errors,external=[],[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.on('websocket',lambda ws:external.append(ws.url))
                def route(r):
                    if r.request.url.startswith(url) or r.request.url.startswith('blob:'):
                        r.continue_()
                    else:
                        external.append(r.request.url);r.abort()
                page.route('**/*',route)
                page.add_init_script(TRACK+"\nwindow.__layoutPlays=[];addEventListener('garden-playback',e=>__layoutPlays.push(e.detail.metadata.id));")
                page.goto(url+'synthetic-seed')
                page.evaluate(SEED.replace('synthetic-no-webgl','synthetic-layout-1'))
                page.evaluate(SECOND_RECORD)
                page.goto(url,wait_until='domcontentloaded')
                for width,height in [(320,690),(860,510)]:
                    print('Checking saved-record layout',width,height,flush=True)
                    page.set_viewport_size({'width':width,'height':height})
                    page.wait_for_function(HEADER_MEASURED)
                    expect(page.locator('#postcard')).to_be_enabled()
                    expect(page.locator('.memory-card')).to_have_count(2)
                    state=page.evaluate(MEASURE)
                    counter=next(x for x in state['controls'] if x['selector']=='.latency-overlay')
                    assert (counter['display']=='none')==(width<=640),counter
                    for card in state['cards']:
                        assert card['hit'],card
                        assert card['label']['left']>=card['card']['left'] and card['label']['right']<=card['card']['right'],card
                        assert card['label']['top']>=card['card']['top'] and card['label']['bottom']<=card['card']['bottom'],card
                        for control in state['controls']:
                            if control['display']!='none' and control['width'] and control['height']:
                                assert not overlaps(card['label'],control),(card,control)
                        page.locator('.memory-card').filter(has_text='2000-01-02' if card['id'].endswith('2') else '2000-01-01').click()
                        page.wait_for_function('(id)=>window.__layoutPlays.at(-1)===id',arg=card['id'])
                    assert page.evaluate('window.__voiceSmoke.micCalls')==0
                    assert not errors and not external,(errors,external)
                    page.screenshot(path=str(output/f'records-{width}x{height}.png'))
                    result={'viewport':[width,height],'layout':state,'real_card_clicks':2,
                      'counter_hidden':counter['display']=='none','page_errors':list(errors),'external_requests':list(external)}
                    report['checks'].append(result)
                    print(json.dumps(result),flush=True)
                page.set_viewport_size({'width':320,'height':690})
                page.evaluate("""async()=>{
                  const db=await new Promise((ok,no)=>{const r=indexedDB.open('voice-garden-memory');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
                  await new Promise((ok,no)=>{const tx=db.transaction('sessions','readwrite');tx.objectStore('sessions').clear();tx.oncomplete=ok;tx.onerror=()=>no(tx.error)});db.close();
                }""")
                page.reload(wait_until='domcontentloaded')
                expect(page.locator('#postcard')).to_be_enabled()
                expect(page.locator('.memory-card')).to_have_count(0)
                page.wait_for_function("document.querySelector('#latency-overlay').textContent.includes('fps')")
                assert page.locator('.latency-overlay').evaluate("e=>getComputedStyle(e).display")!='none'
                assert not errors and not external,(errors,external)
                report['checks'].append({'viewport':[320,690],'empty_list_counter_visible':True})
                print('Empty mobile list restores the counter',flush=True)
                report['status']='Focused browser CSS checks succeeded'
            finally:
                browser.close()
    except Exception as exc:
        report['status']='FAILED';report['failure']=repr(exc)
        raise
    finally:
        (output/'report.json').write_text(json.dumps(report,indent=2)+'\n')
        server.shutdown()


if __name__=='__main__':
    main()
