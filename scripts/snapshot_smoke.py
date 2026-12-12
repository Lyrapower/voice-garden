"""Optional browser smoke test. Serve the Pages build under /voice-garden/."""
import io
import os
import sys
from playwright.sync_api import sync_playwright
from PIL import Image

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:5280/voice-garden/'
assert url.startswith('http://127.0.0.1:')
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
        args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for width, height in [(320, 690), (860, 510)]:
        page = browser.new_page(viewport=dict(width=width, height=height))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
        page.add_init_script("""window.shares = [];
            Object.defineProperty(navigator, 'share', {value: undefined, configurable:true});
            window.mockShare = () => Object.defineProperties(navigator, {
              canShare: {value: () => true},
              share: {value: async data => {
                shares.push([Object.keys(data), data.files.length, data.files[0].type]);
                throw new DOMException('cancel','AbortError');
              }}
            });""")
        page.goto(url)
        page.locator('#postcard:enabled').wait_for()
        assert page.evaluate("document.querySelector('.gh-star').getBoundingClientRect().right") <= width
        snap = page.locator('#postcard')
        save = page.locator('#card a')
        snap.click()
        save.wait_for()
        assert not page.locator('#share-card').is_visible()
        with page.expect_download() as download:
            save.click()
        with Image.open(io.BytesIO(download.value.path().read_bytes())) as im:
            assert im.format == 'PNG' and im.size == (width, height)
            assert im.convert("RGB").getcolors(100) is None
            print('PNG', im.size, flush=True)
        page.keyboard.press('Escape')
        page.evaluate("""() => {
          mockShare();
          const c = document.querySelector('#c');
          c.toBlob = cb => { delete c.toBlob; cb(null); };
        }""")
        snap.click()
        page.get_by_text('Capture failed', exact=False).wait_for()
        assert not save.is_visible()
        page.keyboard.press('Escape')
        snap.click()
        page.locator('#share-card').click()
        assert page.evaluate('shares') == [[['files'], 1, 'image/png']]
        assert save.is_visible()
        page.keyboard.press('Escape')
        page.wait_for_function("!document.querySelector('#card a').hasAttribute('href')")
        assert not errors, errors
        print('fallback, retry, cancel, cleanup OK', flush=True)
        page.close()
    browser.close()
