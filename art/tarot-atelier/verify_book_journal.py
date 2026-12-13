"""Exercise the built ARCANA book through Chrome, without connecting to production.
Run npm run build && npm run preview -- --host 127.0.0.1 --port 4197 in frontend first.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

LOCAL = os.getenv('TAROT_TEST_URL', 'http://127.0.0.1:4197')
HOST = 'https://tarot.lzqqq.org'
OUT = Path(os.getenv('TAROT_SCREENSHOTS', str(Path.home() /
    '.gemini/antigravity/brain/c69a5de3-89b9-4f96-921a-dd104591f2c5/scratch/build_verify/book_journal')))
CATALOG = json.loads((Path(__file__).resolve().parents[2] / 'frontend/src/data/tarotFallback.json').read_text())
SIZES = [(1280, 800), (768, 1024), (390, 844), (320, 568)]


def seed():
    entries = []
    for i, (spread, question) in enumerate([
        ('three_card', '下一步，我想去哪里？'),
        ('celtic_cross', '新工作会带来怎样的变化？'),
        ('yes_no', '现在适合启程吗？'),
        ('single_card', '不应出现在书上的私密文字'),
        ('relationship', '怎样说出心里的话？'),
        ('cross', '如何找到新的方向？'),
        ('three_card', '我在等待什么？'),
    ]):
        layout = next(s for s in CATALOG['spreads'] if s['name'] == spread)
        cards = []
        for j in range(layout['card_count']):
            card = CATALOG['cards'][([17, 9, 19][j] if i == 0 else 2 * i + j)]
            cards.append(dict(name=card['name'], name_cn=card['name_cn'], img=card['img'],
                              reversed=j == 1, position_cn=layout['positions_cn'][j]))
        notes = [dict(cardIndex=j, position_cn=card['position_cn'],
                      text=['星星照亮了来时的路。你已慢慢习惯独自做决定，也愿意给心里的愿望多一点时间。',
                            '灯笼里的光照得不远。留意这几天你总想推迟的那件事，或许可以先找人聊一聊。',
                            '太阳升起时，熟悉的风景也会有新的颜色。给自己一次走出门去的机会。'][j % 3])
                 for j, card in enumerate(cards)]
        folio = dict(overview='你一直想看看远方。眼下最值得留意的，是哪条路让你愿意放慢脚步，多停留一会儿。',
                     pattern_insight='一张牌望向远方，一张向内，最后一张回到明亮的日常。', card_notes=notes,
                     connection_notes=[dict(text='星星和太阳遥遥相望，一盏提灯让夜色有了方向。')],
                     action_anchors=['写下三个想去的地方，为最近的那个留出一个下午。'],
                     closing_note='愿你带着好奇，慢慢出发。')
        entry = dict(id='seed-' + str(i), createdAt=f'2026-12-{13-i:02d}T10:30:00+08:00',
                     spreadName=spread, spreadNameCn=layout['name_cn'], question=question, silent=i == 3,
                     schema=3, cards=cards, source='ai', folio=folio,
                     opening='窗边的灯，还亮着。', beats=notes, advice='这周试着散一次步。')
        if i < 2:
            entry.update(followups=[dict(question='如果仍然犹豫呢？', text='先给自己一个短短的假期。', turn_index=1)],
                         clarifier=dict(card=dict(**cards[0], orientation='正位'), text='留意第一次心动的瞬间。'))
        if i == 2:
            entry.update(verdict='lean_yes')
        if i > 4:
            del entry['folio']
            del entry['opening']
            entry.update(schema=2 if i == 5 else 1, interpretation='旧版释义', synthesis='把手边的事情做完。')
            if i == 6:
                del entry['beats'], entry['synthesis']
        entries.append(entry)
    return entries


# Observe the same WebGLRenderer, scene, camera, and actual GL uploads used by the app.
OBSERVE = """() => {
  window.__THREE_DEVTOOLS__ = new EventTarget()
  window.uploads = 0
  window.frames = []
  for (const key of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D',
                     'compressedTexImage2D', 'compressedTexSubImage2D']) {
    const fn = WebGL2RenderingContext.prototype[key]
    WebGL2RenderingContext.prototype[key] = function(...args) {
      ++uploads
      return fn.apply(this, args)
    }
  }
  __THREE_DEVTOOLS__.addEventListener('observe', ({detail: r}) => {
    if (!r.isWebGLRenderer) return
    window.renderer = r
    const draw = r.render
    r.render = function(scene, camera) {
      const result = draw.apply(this, arguments)
      if (scene.isScene && camera.isPerspectiveCamera) {
        const book = window.book ||= scene.getObjectByName('Journal_Book')?.children.find(m => m.material.name === 'Codex')
        if (book) {
          window.camera = camera
          window.ink = r.properties.get(book.material).uniforms
          if (window.probe && ink) frames.push([performance.now(), r.info.render.calls,
            book.geometry.drawRange.count, ink.uTurnProgress.value, ink.uInkReveal.value])
        }
      }
      return result
    }
  })
}"""


def setup(browser, w, h, entries, fallback=False):
    ctx = browser.new_context(viewport=dict(width=w, height=h), has_touch=True, is_mobile=w < 640,
                              device_scale_factor=1)
    page = ctx.new_page()
    page.set_default_timeout(12000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    def console(message):
        if message.type == 'error' and not (fallback and 'Error creating WebGL context' in message.text):
            errors.append(message.text)

    page.on('console', console)

    def route(req):
        path = req.request.url.removeprefix(HOST)
        # Keep this local, including when production fonts are unavailable.
        if path.startswith('https://fonts.googleapis.com/'):
            return req.fulfill(content_type='text/css', body='')
        if not path.startswith('/'):
            return req.abort()
        if path.startswith('/api/tarot/'):
            return req.fulfill(json=CATALOG.get(path.split('/')[3], []))
        req.fulfill(response=req.fetch(url=LOCAL + path))

    ctx.route('**/*', route)
    page.add_init_script('localStorage.tarot_journal_v1 = ' + json.dumps(json.dumps(entries)))
    page.add_init_script('(' + OBSERVE + ')()')
    if fallback:
        page.add_init_script("""const get = HTMLCanvasElement.prototype.getContext
          HTMLCanvasElement.prototype.getContext = function(k,...a) {return k.startsWith('webgl')?null:get.call(this,k,...a)}""")
    page.goto(HOST + '/journal', wait_until='networkidle')
    page.locator('.journal-controls').wait_for()
    if not fallback:
        page.wait_for_function("window.ink?.uInkReveal.value === 1 && document.querySelector('.at-stage').dataset.stage === '1'")
        page.wait_for_timeout(450)
    assert not errors, errors
    return ctx, page, errors


PROJECT = """([u,v]) => {
  const {position:p,uv,aLeaf} = book.geometry.attributes
  const pair = []
  for(let i=0; i<p.count; i++) {
    if(aLeaf.getX(i) || Math.abs(uv.getX(i) - u) > 1e-5) continue
    pair[uv.getY(i)] = camera.position.clone().fromBufferAttribute(p,i)
  }
  const point = pair[0].lerp(pair[1],v).applyMatrix4(book.matrixWorld).project(camera)
  return [(point.x+1)*innerWidth/2, (1-point.y)*innerHeight/2]
}"""


def on_paper(page, u, v, tap=False):
    x, y = page.evaluate(PROJECT, [u, v])
    if tap:
        page.touchscreen.tap(x, y)
    else:
        page.mouse.click(x, y)


def check_layout(page, w, detail=False):
    lo = 0.5 if detail else 0
    widths = []
    for v in [0, 0.5, 1]:
        left, top = page.evaluate(PROJECT, [lo, v])
        right, bottom = page.evaluate(PROJECT, [lo + 0.5, v])
        widths.append(round(right - left, 2))
        if w < 640 or not detail:
            assert left >= 16, left
        if w < 640 or detail:
            assert right <= w - 16, right
        assert min(top, bottom) >= 66
        assert max(top, bottom) <= page.locator('.journal-controls').bounding_box()['y'] - 20
    assert min(widths) >= {1280: 337, 768: 350, 390: 340, 320: 275}[w], widths
    assert page.evaluate("""() => {
      const stage = document.querySelector('.at-stage')
      return stage.scrollWidth<=innerWidth && document.documentElement.scrollWidth<=innerWidth &&
        !document.querySelector('.at-journal, .at-side') &&
        [...document.querySelectorAll('.journal-controls button')].every(el => {
          const {x,width,height} = el.getBoundingClientRect()
          return !width || (width>=44 && height>=44 && x>=0 && x+width<=innerWidth)
        })
    }""")
    return widths


def swipe(cdp, x, y, delta):
    for i in range(9):
        cdp.send('Input.dispatchTouchEvent', dict(type='touchStart' if not i else 'touchMove',
                 touchPoints=[dict(x=x + delta * i / 8, y=y)]))
    cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))


def landed(page, index, focus=None):
    selector = f'.journal-controls[data-entry="{index}"]'
    if focus:
        selector += f'[data-focus="{focus}"]'
    page.locator(selector).wait_for()
    page.wait_for_function('ink.uInkReveal.value===1 && book.geometry.drawRange.count===240')


def timing(frames):
    gaps = sorted(b[0] - a[0] for a, b in zip(frames, frames[1:]))
    return dict(fps=round(1000 * len(gaps) / (frames[-1][0] - frames[0][0]), 2),
                p95_ms=round(gaps[int(len(gaps) * .95)], 2), frames=len(gaps))


def benchmark(page, cdp):
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    try:
        page.wait_for_timeout(500)
        before = page.evaluate('() => { frames=[]; window.probe=true; return uploads }')
        page.wait_for_timeout(2050)
        idle = timing(page.evaluate('frames'))
        for i in range(5):
            page.mouse.move(*page.evaluate(PROJECT, [.25, (300 + i * 192) / 1336]), steps=3)
            page.wait_for_function('ink.uHoverRect.value.z>0')
        page.mouse.move(2, 2)
        page.wait_for_timeout(100)
        idle_uploads = page.evaluate('uploads') - before
        assert idle_uploads == 0
        memory = page.evaluate('({ ...renderer.info.memory })')
        calls = page.evaluate('renderer.info.render.calls')
        page.evaluate('frames=[]')
        samples = []
        for i in range(40):
            offset = i % 12
            index = offset + 1 if offset < 6 else 11 - offset
            page.keyboard.press('ArrowDown' if offset < 6 else 'ArrowUp')
            landed(page, index)
            samples.append(page.evaluate('({...renderer.info.memory})'))
        frames = page.evaluate('() => { probe=false; return frames }')
        active = [f for f in frames if f[2] == 1200]
        assert len(active) > 40 * 10
        assert sum(f[2] == 1200 and g[2] == 240 for f, g in zip(frames, frames[1:])) == 40
        assert all(s == memory for s in samples), (memory, samples)
        assert max(f[1] for f in active) == calls
        return dict(idle=idle, switching=timing(frames), calls=calls, peak_turn_calls=max(f[1] for f in active),
                    idle_hover_uploads=idle_uploads,
                    switches=len(samples), before=memory, after=samples[-1])
    finally:
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})


def verify(browser, w, h, performance=True):
    ctx, page, errors = setup(browser, w, h, seed())
    cdp = ctx.new_cdp_session(page)
    mobile = w < 640
    results = {}
    try:
        results['index'] = check_layout(page, w)
        if w != 320:
            page.screenshot(path=OUT / f'{w}-journal-{"index" if mobile else "spread"}.png')
        assert page.locator('.journal-index button').count() == 7
        assert '不应出现在书上' not in page.locator('.journal-index').text_content()
        idle_calls = page.evaluate('() => {window.probe=true; frames=[]; return renderer.info.render.calls}')
        on_paper(page, .25, .38, mobile)
        page.wait_for_function('ink.uTurnProgress.value > .25')
        if w == 1280:
            page.screenshot(path=OUT / '1280-journal-pageturn-mid.png')
        landed(page, 1, 'detail')
        results['detail'] = check_layout(page, w, True)
        assert page.evaluate("""frames.some(f=>f[2]===1200 && f[3]>0.2 && f[3]<.8)
            && frames.some(f=>f[2]===240 && f[4]>.65 && f[4]<.95)""")
        assert page.evaluate('Math.max(...frames.filter(f=>f[2]===1200).map(f=>f[1]))') == idle_calls
        page.evaluate('probe=false')
        if mobile:
            swipe(cdp, w*.24, h*.52, w*.52)
            landed(page, 1, 'index')
            on_paper(page, .25, .23, True)
            landed(page, 0, 'detail')
            page.screenshot(path=OUT / f'{w}-journal-detail.png')
            page.get_by_text('目录', exact=True).tap()
            landed(page, 0, 'index')
            swipe(cdp, w*.75, h*.52, -w*.52)
            landed(page, 0, 'detail')
        else:
            on_paper(page, .25, .23)
            landed(page, 0)
        on_paper(page, .75, .48, mobile)
        page.locator('.journal-folio[open]').wait_for()
        assert page.locator('.journal-folio .at-card-note').count() == 4
        assert '烛下续谈' in page.locator('.journal-scroll').inner_text()
        if w == 1280:
            page.screenshot(path=OUT / '1280-journal-folio-modal.png')
        page.locator('.journal-scroll').hover()
        page.mouse.wheel(0, 2000)
        page.wait_for_function("document.querySelector('.journal-scroll').scrollTop>0")
        page.keyboard.press('Escape')
        page.locator('.journal-folio').wait_for(state='detached')
        landed(page, 0)
        if mobile:
            swipe(cdp, w*.25, h*.5, w*.52)
            landed(page, 0, 'index')
        on_paper(page, .375, .93, mobile)
        landed(page, 5, 'index')
        page.keyboard.press('ArrowRight')
        landed(page, 5)
        page.keyboard.press('ArrowLeft')
        landed(page, 0)
        if performance:
            results['cpu4x'] = benchmark(page, cdp)
        if w == 1280:
            for ext in ('txt', 'png'):
                page.get_by_text('导出', exact=True).click()
                with page.expect_download() as event:
                    page.get_by_text(ext.upper(), exact=False).click()
                download = event.value
                assert download.suggested_filename.endswith('.' + ext)
                content = download.path().read_bytes()
                if ext == 'txt':
                    assert '写下三个' in content.decode('utf8')
                else:
                    assert content.startswith(b'\x89PNG')
        page.locator('.at-brand').click()
        page.wait_for_url(HOST + '/')
        page.wait_for_function('ink.uOpen.value===0 && ink.uSpread.value === book.material.map && ink.uPrevious.value === book.material.map')
        page.wait_for_timeout(1450)
        if w == 1280:
            page.screenshot(path=OUT / '1280-leave-restored-chart.png')
        page.locator('.at-overview nav button').last.click()
        landed(page, 0)
        page.wait_for_function('ink.uOpen.value===1')
        page.on('dialog', lambda dialog: dialog.accept() if '本机' in dialog.message else dialog.dismiss())
        for action in ['删除', '清空手记']:
            page.locator('.journal-more').click()
            page.get_by_text(action, exact=True).click()
            page.wait_for_function("JSON.parse(localStorage.tarot_journal_v1).length===" + ('6' if action == '删除' else '0'))
        page.wait_for_timeout(950)
        if w == 1280:
            page.screenshot(path=OUT / '1280-journal-empty.png')
        on_paper(page, .775, .72, mobile)
        page.wait_for_url(HOST + '/ritual')
        assert not errors, errors
        return results
    finally:
        ctx.unroute_all(behavior='wait')
        ctx.close()



def verify_access(browser):
    ctx, page, errors = setup(browser, 320, 568, seed(), fallback=True)
    try:
        page.locator('.at-stage[data-stage=fallback]').wait_for()
        page.locator('.journal-static .journal-index button').first.tap()
        assert '烛下续谈' in page.locator('.journal-static').inner_text()
        page.get_by_text('展阅长文', exact=True).tap()
        page.locator('.journal-folio[open]').wait_for()
        page.keyboard.press('Escape')
        page.get_by_text('目录', exact=True).tap()
        page.get_by_text('下页 ›', exact=True).tap()
        page.locator('.journal-static .journal-index button').last.tap()
        assert '旧版释义' in page.locator('.journal-static').inner_text()
        assert not errors, errors
    finally:
        ctx.unroute_all(behavior='wait')
        ctx.close()

    ctx, page, errors = setup(browser, 390, 844, seed())
    try:
        page.emulate_media(reduced_motion='reduce')
        page.evaluate('frames=[]; probe=true')
        page.keyboard.press('Tab')
        page.wait_for_function("document.activeElement.matches('.journal-index button')")
        page.keyboard.press('ArrowDown')
        landed(page, 1)
        assert page.locator('.journal-index button:focus').get_attribute('aria-current') == 'true'
        page.keyboard.press('Space')
        page.locator('.journal-folio[open]').wait_for()
        page.keyboard.press('Escape')
        on_paper(page, .25, .23, True)
        landed(page, 0, 'detail')
        page.wait_for_timeout(80)
        check_layout(page, 390, True)
        assert page.evaluate('frames.length>2 && frames.every(f => f[2]===240 && f[4]===1)')
        page.locator('.journal-more').tap()
        page.get_by_text('重温星象', exact=True).tap()
        page.locator('.at-stage[data-station=ritual][data-expanded=true][data-phase=reading][data-drawn="3"]').wait_for()
        assert page.evaluate("ink.uOpen.value===0 && ink.uSpread.value===book.material.map")
        assert not errors, errors
    finally:
        ctx.unroute_all(behavior='wait')
        ctx.close()

    ctx, page, errors = setup(browser, 768, 1024, seed())
    try:
        page.evaluate("renderer.getContext().getExtension('WEBGL_lose_context').loseContext()")
        page.locator('.at-stage[data-stage=fallback] .journal-index button').first.click()
        assert '烛下续谈' in page.locator('.journal-static').inner_text()
        page.locator('.journal-controls .replay').click()
        page.locator('.at-stage[data-station=ritual][data-expanded=true][data-phase=reading][data-drawn="3"]').wait_for()
        assert not errors, errors
    finally:
        ctx.unroute_all(behavior='wait')
        ctx.close()
    print('PASS webgl fallback, keyboard, reduced motion, replay, lost context', flush=True)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        chrome = playwright.chromium.launch(channel='chrome', headless=True)
        try:
            report = {}
            if not os.getenv("WIDTH"):
                verify_access(chrome)
            for width, height in SIZES:
                if os.getenv('WIDTH') and int(os.environ['WIDTH']) != width:
                    continue
                report[width] = verify(chrome, width, height, not os.getenv('QUICK'))
                print(width, report[width], flush=True)
                if not os.getenv('QUICK') and not os.getenv('WIDTH'):
                    (OUT / 'results.json').write_text(json.dumps(report, indent=2))
        finally:
            chrome.close()
