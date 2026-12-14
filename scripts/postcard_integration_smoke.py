"""Serve a Pages build and exercise PNG export, synthetic takes and GPU fallback.

Requires Playwright for Python, Chromium and Pillow. No microphone is used.
Run after npm run build:pages, optionally setting CHROMIUM_PATH, with --output DIR.
Native operating-system share sheets and audio quality are outside this check.
"""
import argparse
from functools import partial
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import threading
import time

from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TRACK = """(() => {
  const probe = window.__voiceSmoke = {created: [], revoked: [], micCalls: 0,
    audioStarted: 0, playbackTime: 0, clicks: []};
  document.addEventListener('click', event => {
    const element = event.target.closest?.('button,a');
    if (element) probe.clicks.push({id:element.id, download:element.hasAttribute('download'), trusted:event.isTrusted});
  }, true);
  const create = URL.createObjectURL.bind(URL);
  URL.createObjectURL = blob => {
    const url = create(blob);
    probe.created.push({url, type: blob.type, size: blob.size});
    return url;
  };
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = url => { probe.revoked.push(url); return revoke(url); };
  if (navigator.mediaDevices) {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (...args) => { probe.micCalls++; return get(...args); };
  }
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function(...args) {
    const result = start.apply(this, args); probe.audioStarted++; return result;
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function(...args) {
    this.addEventListener('timeupdate', () => {
      probe.playbackTime = Math.max(probe.playbackTime, this.currentTime);
    });
    return play.apply(this, args);
  };
})();"""
SEED = """async () => {
  const db = await new Promise((ok, no) => {
    const req = indexedDB.open('voice-garden-memory', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('sessions', {keyPath:'id'});
    req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error);
  });
  const metadata = {id:'synthetic-no-webgl', createdAt:'2000-01-01T00:00:00Z',
    durationSec:0.1, keyFreqs:{voice:220, ai:220}, intervalSec:2};
  const buffer = new ArrayBuffer(3244);
  const view = new DataView(buffer);
  const text = (offset, value) => [...value].forEach((c, i) => view.setUint8(offset+i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 3236, true); text(8, 'WAVEfmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,16000,true); view.setUint32(28,32000,true);
  view.setUint16(32,2,true); view.setUint16(34,16,true);
  text(36,'data'); view.setUint32(40,3200,true);
  for (let i=44; i<3244; i+=2) view.setInt16(i, i%4 ? 1000 : -1000, true);
  const keyframes = [{t:0, uniforms:{u_density:1,u_colorShift:0,u_coherence:1,u_audioRMS:0.1},
    camera:{x:100,y:60,z:0,tx:0,ty:-8,tz:0}}];
  await new Promise((ok, no) => {
    const tx = db.transaction('sessions', 'readwrite');
    tx.objectStore('sessions').add({id:metadata.id, metadata,
      audio:new Blob([buffer],{type:'audio/wav'}),
      keyframes:JSON.stringify({metadata, intervalSec:2, keyframes})});
    tx.oncomplete=ok; tx.onerror=()=>no(tx.error);
  });
  db.close();
}"""
READ_TAKES = """async () => {
  const db = await new Promise((ok, no) => {
    const req = indexedDB.open('voice-garden-memory');
    req.onsuccess=()=>ok(req.result); req.onerror=()=>no(req.error);
  });
  const rows = await new Promise((ok,no) => {
    const req = db.transaction('sessions').objectStore('sessions').getAll();
    req.onsuccess=()=>ok(req.result); req.onerror=()=>no(req.error);
  });
  db.close();
  return Promise.all(rows.map(async row => {
    const buffer = await row.audio.arrayBuffer();
    const values = new Int16Array(buffer,44);
    return {bytes:buffer.byteLength, type:row.audio.type,
      riff:String.fromCharCode(...new Uint8Array(buffer).slice(0,4)),
      nonSilent:values.some(v=>Math.abs(v)>500),
      keyframes:JSON.parse(row.keyframes).keyframes.length};
  }));
}"""

HEADER_MEASURED = """() => {
  const bottom=document.querySelector('.top-bar').getBoundingClientRect().bottom;
  const measured=parseFloat(document.documentElement.style.getPropertyValue('--top-bar-bottom'));
  return measured===Math.ceil(bottom) &&
    document.querySelector('#gui-mount').getBoundingClientRect().top>=bottom+8;
}"""


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        return super().translate_path(path.removeprefix('/voice-garden'))

    def do_GET(self):
        if self.path == '/voice-garden/synthetic-seed':
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
            self.end_headers()
            self.wfile.write(b'<!doctype html><title>Synthetic fixture</title>')
        else:
            super().do_GET()

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    assert (ROOT/'dist/index.html').exists(), 'Build the Pages bundle first.'
    server = ThreadingHTTPServer(('127.0.0.1',0), partial(Handler,directory=str(ROOT/'dist')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/voice-garden/'
    report = {'checks':[], 'runtime': 'Chromium with SwiftShader for rendering',
              'limitations':['Synthetic demo audio only', 'Native share sheets untested',
                             'Physical microphone and audio quality untested',
                             'Software GPU timings do not establish hardware performance']}

    def record(name, **data):
        report['checks'].append({'check':name, **data})
        print(json.dumps(report['checks'][-1], ensure_ascii=False), flush=True)

    def page_for(browser, width, height):
        page = browser.new_page(viewport={'width':width,'height':height}, device_scale_factor=1)
        page.set_default_timeout(30000)
        page.set_default_navigation_timeout(60000)
        errors, external = [], []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.on('websocket', lambda ws: external.append(ws.url))
        def route(request):
            if request.request.url.startswith(url) or request.request.url.startswith('blob:'):
                request.continue_()
            else:
                external.append(request.request.url)
                request.abort()
        page.route('**/*', route)
        page.add_init_script(TRACK)
        return page, errors, external

    def assert_quiet(page, errors, external):
        assert not errors, errors
        assert not external, external
        assert page.evaluate('window.__voiceSmoke.micCalls') == 0

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            report['chromium'] = browser.version
            report['host_load_start'] = os.getloadavg()
            print('Chromium', browser.version, 'host load', os.getloadavg(), flush=True)
            try:
                for width,height in [(320,690),(860,510)]:
                    page, errors, external = page_for(browser,width,height)
                    try:
                        print('Opening viewport', width, height, flush=True)
                        page.goto(url, wait_until='domcontentloaded')
                        snap = page.get_by_role('button',name='Snapshot',exact=True)
                        expect(snap).to_be_enabled(timeout=30000)
                        for selector in ['#postcard','.gh-star']:
                            box=page.locator(selector).bounding_box()
                            assert box and box['x']>=0 and box['x']+box['width']<=width
                        started=time.monotonic()
                        print('Snapshot pointer click', width, height, flush=True)
                        snap.click()
                        print('Snapshot click returned', round(time.monotonic()-started,3), flush=True)
                        expect(page.get_by_role('dialog')).to_be_visible()
                        page.wait_for_function("document.querySelector('#card img').complete && document.querySelector('#card img').naturalWidth>0")
                        save=page.get_by_role('link',name='Save PNG',exact=True)
                        with page.expect_download() as download:
                            save.click()
                        downloaded=output/f'postcard-{width}x{height}.png'
                        download.value.save_as(downloaded)
                        with Image.open(downloaded) as im:
                            assert im.format=='PNG' and im.size==(width,height)
                            assert im.convert('RGB').getcolors(100) is None
                            assert not {'exif','XML:com.adobe.xmp','Comment'}.intersection(im.info)
                        page.screenshot(path=str(output/f'dialog-{width}x{height}.png'))
                        assert page.evaluate("window.__voiceSmoke.clicks.some(c=>c.id==='postcard' && c.trusted)")
                        assert page.evaluate("window.__voiceSmoke.clicks.some(c=>c.download && c.trusted)")
                        png_url=save.get_attribute('href')
                        page.get_by_role('button',name='Close snapshot',exact=True).click()
                        expect(page.get_by_role('dialog')).not_to_be_visible()
                        page.wait_for_function("!document.querySelector('#card a').hasAttribute('href')")
                        assert png_url in page.evaluate('window.__voiceSmoke.revoked')
                        expect(snap).to_be_focused()
                        assert_quiet(page,errors,external)
                        record('real_pointer_snapshot_download_and_close',viewport=[width,height],
                            png_bytes=downloaded.stat().st_size,
                            sha256=hashlib.sha256(downloaded.read_bytes()).hexdigest(),
                            elapsed_seconds=round(time.monotonic()-started,3),
                            png_url_revoked=True, trusted_pointer_clicks=True, external_requests=external, page_errors=errors)

                        # Force a header-height change without a window resize to exercise ResizeObserver.
                        page.locator('.top-bar').evaluate("e=>e.style.paddingBottom='25px'")
                        page.wait_for_function(HEADER_MEASURED)
                        enlarged_header=page.locator('.top-bar').bounding_box()
                        page.locator('.top-bar').evaluate("e=>e.style.removeProperty('padding-bottom')")
                        page.wait_for_function(HEADER_MEASURED)
                        record('header_resize_observer',viewport=[width,height],
                            temporary_header_height=enlarged_header['height'])

                        garden=page.locator('#gui-mount > .lil-gui.root > .title')
                        expect(garden).to_have_text('Garden')
                        expect(garden).to_have_attribute('role','button')
                        expect(garden).to_have_attribute('aria-expanded','false')
                        garden.click()
                        expect(garden).to_have_attribute('aria-expanded','true')
                        print('Garden panel opened by pointer',flush=True)
                        record_button=page.get_by_role('button',name='Record session',exact=True)
                        record_button.click()
                        expect(page.locator('.session-notice')).to_contain_text('Play the demo')
                        assert page.locator('.memory-card').count()==0
                        page.locator('#btn-demo').click()
                        page.wait_for_function('window.__voiceSmoke.audioStarted>0')
                        for count in (1,2):
                            print('Synthetic take',count,flush=True)
                            record_button.click()
                            expect(page.locator('#btn-stop')).to_be_visible()
                            expect(record_button).to_be_disabled()
                            page.wait_for_timeout(1200)
                            page.locator('#btn-stop').click()
                            page.wait_for_function('(n)=>document.querySelectorAll(".memory-card").length===n',arg=count)
                            expect(page.locator('#btn-stop')).not_to_be_visible()
                            expect(record_button).to_be_enabled()
                        page.locator('#btn-demo').click()
                        garden.click()
                        expect(garden).to_have_attribute('aria-expanded','false')
                        layout=page.evaluate('''() => {
                          const header=document.querySelector('.top-bar').getBoundingClientRect();
                          const gui=document.querySelector('#gui-mount').getBoundingClientRect();
                          const card=document.querySelector('.memory-card');
                          const rect=card.getBoundingClientRect();
                          const text=document.createRange(); text.selectNodeContents(card);
                          const label=text.getBoundingClientRect();
                          return {headerBottom:header.bottom,guiTop:gui.top,cardTop:rect.top,
                            labelTop:label.top,labelBottom:label.bottom,
                            cardHit:document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)?.closest('.memory-card')===card};
                        }''')
                        assert layout['guiTop']>=layout['headerBottom']+8,layout
                        assert layout['cardTop']>=layout['headerBottom']+8,layout
                        assert layout['labelTop']>=layout['headerBottom']+8 and layout['cardHit'],layout
                        print('Header clearance',json.dumps(layout),flush=True)
                        print('Replaying recorded synthetic audio',flush=True)
                        page.locator('.memory-card').first.click()
                        page.wait_for_function('window.__voiceSmoke.playbackTime>0')
                        playback_time=page.evaluate('window.__voiceSmoke.playbackTime')
                        rows=page.evaluate(READ_TAKES)
                        assert len(rows)==2 and all(row['type']=='audio/wav' and row['riff']=='RIFF'
                            and row['bytes']>1024 and row['nonSilent'] and row['keyframes']>0 for row in rows),rows
                        assert_quiet(page,errors,external)
                        print('Reloading saved synthetic takes',flush=True)
                        page.reload(wait_until='domcontentloaded')
                        page.wait_for_function('document.querySelectorAll(".memory-card").length===2')
                        assert page.evaluate(READ_TAKES)==rows
                        assert_quiet(page,errors,external)
                        page.screenshot(path=str(output/f'two-recorded-synthetic-takes-{width}x{height}.png'))
                        record('two_synthetic_takes_playback_and_reload',viewport=[width,height],rows=rows,layout=layout,
                            playback_clock_seconds=playback_time,external_requests=external,page_errors=errors)
                    except Exception:
                        try:
                            page.screenshot(path=str(output/f'failure-{width}x{height}.png'),timeout=10000)
                        except Exception:
                            pass
                        raise
                    finally:
                        page.close()
            finally:
                browser.close()

            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--disable-webgl'])
            try:
                page,errors,external=page_for(browser,860,510)
                page.add_init_script("window.ResizeObserver=class {observe(){throw new Error('synthetic unsupported observer')}}")
                page.goto(url+'synthetic-seed')
                page.evaluate(SEED)
                page.goto(url,wait_until='domcontentloaded')
                page.locator('.memory-card').wait_for(state='attached')
                expect(page.locator('.session-notice')).to_contain_text('WebGL 2 is unavailable.')
                expect(page.get_by_role('button',name='Snapshot',exact=True)).to_be_disabled()
                assert page.locator('.bottom-bar button').evaluate_all('(els)=>els.every(e=>e.disabled)')
                assert page.locator('#c').evaluate('(c)=>c.getContext("webgl2")===null')
                state=page.locator('#memory-hall').evaluate('(e)=>({hidden:e.hidden,display:getComputedStyle(e).display})')
                assert state=={'hidden':True,'display':'none'},state
                expect(page.locator('.memory-card')).not_to_be_visible()
                assert page.locator('.session-notice').evaluate('(e)=>getComputedStyle(e).position')=='fixed'
                # A synthetic inset changes the header position but not its height.
                page.locator('.top-bar').evaluate("e=>{e.style.top='34px';window.dispatchEvent(new Event('resize'))}")
                page.wait_for_function(HEADER_MEASURED)
                inset_bottom=page.locator('.top-bar').evaluate('(e)=>e.getBoundingClientRect().bottom')
                page.locator('.top-bar').evaluate("e=>{e.style.removeProperty('top');window.dispatchEvent(new Event('resize'))}")
                page.wait_for_function(HEADER_MEASURED)
                page.screenshot(path=str(output/'no-webgl-preserved-records.png'))
                assert len(page.evaluate(READ_TAKES))==1
                assert_quiet(page,errors,external)
                record('real_webgl_disabled_with_existing_synthetic_record',memory_state=state,
                    snapshot_disabled=True,controls_disabled=True,record_retained=True,
                    simulated_inset_header_bottom=inset_bottom,unsupported_layout_observer_injected=True,
                    external_requests=external,page_errors=errors)
            finally:
                browser.close()
        report['status']='Executed browser checks succeeded'
    except Exception as exc:
        report['status']='FAILED'
        report['failure']=repr(exc)
        report['host_load_failure']=os.getloadavg()
        raise
    finally:
        (output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
        server.shutdown()


if __name__=='__main__':
    main()
