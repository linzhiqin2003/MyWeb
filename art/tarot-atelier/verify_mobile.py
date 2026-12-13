"""Live ARCANA regression. Run with Vite and Django running. Uses real local readings.

Chrome dispatches touch events via CDP. No mocks or programmatic scrollTop writes.
Use --size 390x844 to repeat a single viewport during development.
"""
import argparse
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = os.getenv('TAROT_TEST_URL', 'http://localhost:5173').rstrip('/') + '/tarot'
OUT = Path(os.getenv('TAROT_SCREENSHOTS', str(Path.home() /
    '.gemini/antigravity/brain/c69a5de3-89b9-4f96-921a-dd104591f2c5/scratch/mobile_e2e')))
SIZES = ['390x844', '390x700', '320x568', '1280x800', '768x1024']
DESTINATIONS = ['ritual', 'daily', 'yesno', 'codex', 'journal']

# Observe the native media element without replacing its playback implementation.
MEDIA = """() => {
  const original = HTMLMediaElement.prototype.play
  window.plays = 0
  HTMLMediaElement.prototype.play = function(...args) {
    if (this.src.includes('atelier-bgm')) { window.song = this; ++window.plays }
    return original.apply(this, args)
  }
}"""
FPS = """() => new Promise(resolve => {
  const frames = []
  function sample(now) {
    frames.push(now)
    if (now - frames[0] < 2000) return requestAnimationFrame(sample)
    const dt = frames.slice(1).map((t,i) => t - frames[i]).sort((a,b) => a-b)
    resolve({fps: +(1000 * dt.length / (now - frames[0])).toFixed(1),
             p95ms: +dt[Math.floor(dt.length * .95)].toFixed(2), frames: dt.length})
  }
  requestAnimationFrame(sample)
})"""
LAYOUT = """() => {
  const stage = document.querySelector('.at-stage')
  const width = document.documentElement.clientWidth
  const overflow = [], blur = []
  if (document.documentElement.scrollWidth > width || stage.scrollWidth > width) overflow.push('page')
  for (const element of document.querySelectorAll('body *')) {
    const style = getComputedStyle(element)
    if ((style.backdropFilter || style.webkitBackdropFilter || '').includes('blur')) blur.push(element.tagName)
    if (!element.matches('.at-stage :is(button,input,summary,header,footer,section,nav,.at-scroll,.at-panel)')) continue
    const rect = element.getBoundingClientRect()
    if (rect.width && !element.closest('.at-filters') && (rect.left < -1 || rect.right > width+1))
      overflow.push(element.className || element.tagName)
  }
  return {overflow, blur}
}"""


class Tour:
    def __init__(self, browser, size):
        self.size = size
        self.w, self.h = map(int, size.split('x'))
        self.mobile = self.w < 768 or self.w / self.h <= .85
        self.ctx = browser.new_context(viewport=dict(width=self.w, height=self.h), has_touch=True,
                                       is_mobile=self.mobile, device_scale_factor=1)
        self.p = self.ctx.new_page()
        self.p.set_default_timeout(10000)
        self.cdp = self.ctx.new_cdp_session(self.p)
        self.stage = self.p.locator('.at-stage')
        self.p.add_init_script('(' + MEDIA + ')()')
        self.data = dict(errors=[], consoleErrors=[], overflow=[], blur=[], screenshots=[], checks=0,
                         swipes=0, visited=[], api=[], clearance={})
        self.p.on('pageerror', lambda err: self.data['errors'].append(str(err)))
        self.p.on('console', lambda m: self.data['consoleErrors'].append(m.text) if m.type == 'error' else None)
        self.p.on('response', self.response)

    def response(self, response):
        if '/api/tarot/' in response.url:
            self.data['api'].append([response.url.split('/api/tarot/')[1].split('?')[0], response.status])

    def wait(self, key, value, timeout=10000):
        self.p.locator(f'.at-stage[data-{key}="{value}"]').wait_for(timeout=timeout)

    def tap(self, selector):
        self.p.locator(selector).tap()

    def checkpoint(self, label, screenshot=False, clearance=False):
        result = self.p.evaluate(LAYOUT)
        self.data['checks'] += 1
        for key in ('overflow', 'blur'):
            if result[key]:
                self.data[key].append([label, result[key]])
        if screenshot:
            file = OUT / f'{label}-{self.w if self.h != 700 else self.size}.png'
            self.p.screenshot(path=file)
            self.data['screenshots'].append(file.name)
        if clearance and self.mobile:
            margins = self.stage.evaluate('e => [+e.dataset.sideClearance, +e.dataset.bottomClearance]')
            self.data['clearance'][label] = margins
            assert margins[0] >= 16 and margins[1] >= 20, (label, margins)
        assert not result['overflow'] and not result['blur'], (label, result)
        print(self.size, label, flush=True)

    def swipe(self, x, y, dx, dy):
        self.data['swipes'] += 1

        def touch(kind, points):
            self.cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points})

        touch('touchStart', [dict(x=x, y=y)])
        for i in range(1, 12):
            touch('touchMove', [dict(x=x + dx*i/11, y=y + dy*i/11)])
            self.p.wait_for_timeout(14)
        touch('touchEnd', [])
        self.p.wait_for_timeout(340)

    def scroll(self, selector):
        box = self.p.locator(selector).bounding_box()
        self.swipe(box['x'] + box['width']*.46, box['y'] + box['height']*.38, 0, -box['height']*.75)

    def open_station(self, key):
        buttons = self.p.locator('.at-overview nav button')
        buttons.nth(DESTINATIONS.index(key)).tap()
        self.wait('station', key)
        self.data['visited'].append(key)
        self.p.wait_for_timeout(1250)

    def home(self):
        self.tap('.at-brand')
        self.wait('station', 'overview')
        self.p.wait_for_timeout(500)

    def overview(self):
        self.p.goto(URL, wait_until='domcontentloaded', timeout=30000)
        self.wait('stage', '1', 30000)
        self.p.wait_for_load_state('networkidle', timeout=30000)
        self.p.wait_for_timeout(1500)
        self.wait('bgm-state', 'locked')
        buttons = self.p.locator('.at-overview nav button')
        widths = buttons.evaluate_all('els => els.map(e=>e.getBoundingClientRect().width)')
        assert len(widths) == 5 and (not self.mobile or max(widths) - min(widths) < 1)
        self.checkpoint('overview', True, True)
        self.tap('[aria-label="切换地点"].at-round')
        self.wait('bgm-state', 'playing')
        menu = self.p.locator('.at-menu').bounding_box()
        hud = self.p.locator('.at-top').bounding_box()
        assert menu['y'] >= hud['y'] + hud['height'] and menu['y'] + menu['height'] <= self.h
        self.scroll('.at-menu')
        self.wait('station', 'overview')
        self.checkpoint('menu')
        self.p.touchscreen.tap(10, int(self.h*.66))
        self.p.wait_for_function('document.activeElement.matches(".at-round[aria-expanded=false]")')
        self.p.wait_for_function('song.loop && !song.paused && song.currentTime > 0 && Math.abs(song.volume-.42)<.001')
        self.tap('[aria-label="静音"]')
        self.wait('bgm-state', 'muted')
        at = self.p.evaluate('song.currentTime')
        self.p.wait_for_timeout(250)
        assert self.p.evaluate("song.paused && localStorage.arcana_atelier_muted_v1 === '1'")
        assert abs(self.p.evaluate('song.currentTime') - at) < .02
        self.tap('[aria-label="开启声音"]')
        self.wait('bgm-state', 'playing')
        assert self.p.evaluate('song.currentTime') >= at
        self.data['fps'] = self.p.evaluate(FPS)
        self.cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
        try:
            self.p.wait_for_timeout(400)
            self.data['cpu4x'] = self.p.evaluate(FPS)
        finally:
            self.cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})

    def codex(self):
        self.open_station('codex')
        self.wait('codex-pose', 'front')
        grid = self.p.locator('.at-codex-list')
        results = grid.evaluate('e=>e.clientHeight')
        self.data['gridHeight'] = results
        if self.mobile:
            assert results >= (132 if self.w == 320 else 200), results
            assert self.p.locator('.at-index').evaluate("e=>getComputedStyle(e).gridTemplateColumns.split(' ').length") == 3
        self.checkpoint('codex-browse', True, True)
        strip = self.p.locator('.at-filters')
        if strip.evaluate('e=>e.scrollWidth>e.clientWidth'):
            b = strip.bounding_box()
            self.swipe(b['x'] + b['width']*.88, b['y']+22, -b['width']*.59, 0)
            assert strip.evaluate('e=>e.scrollLeft') > 0
        strip.get_by_text('星币', exact=True).tap()
        assert self.p.locator('.at-index button').count() == 14
        strip.get_by_text('大阿卡纳', exact=True).tap()
        search = self.p.locator('.at-codex input')
        search.tap()
        search.fill('e')
        search.press('Enter')
        if not self.mobile:
            strip.get_by_text('全部', exact=True).tap()
        pressed = strip.locator('[aria-pressed=true]').inner_text()
        last = self.p.locator('.at-index button').last
        for _ in range(10):
            if grid.evaluate('e=>e.scrollHeight-e.scrollTop-e.clientHeight<=1'):
                break
            self.scroll('.at-codex-list')
        assert grid.evaluate('e=>e.scrollHeight-e.scrollTop-e.clientHeight<=1')
        self.p.wait_for_timeout(350)
        scroll = grid.evaluate('e=>e.scrollTop')
        assert scroll > 0, (scroll, pressed)
        self.data['browseScroll'] = scroll
        name = last.inner_text()
        last.tap()
        self.wait('codex-pose', 'drawer')
        self.wait('codex-pose', 'front')
        title_sel = '.at-codex h2' if self.mobile else '.at-codex-lore h2'
        meanings_sel = '.at-meanings' if self.mobile else '.at-codex-lore'
        assert self.p.locator(title_sel).inner_text() == name
        assert '阴影' in self.p.locator(meanings_sel).inner_text()
        if self.mobile:
            assert not grid.is_visible()
            self.tap('.at-codex [aria-label="上一张"]')
            assert self.p.locator('.at-codex h2').inner_text() != name
            self.tap('.at-codex [aria-label="下一张"]')
            self.wait('codex-pose', 'drawer')
            self.wait('codex-pose', 'front')
        else:
            lore_box = self.p.locator('.at-codex-lore').bounding_box()
            side_box = self.p.locator('.at-codex').bounding_box()
            assert lore_box['x'] + lore_box['width'] < side_box['x'] - 240, (lore_box, side_box)
            assert grid.is_visible() and search.is_visible()
            assert results >= 400, results
            self.tap('.at-codex-lore [aria-label="上一张"]')
            assert self.p.locator('.at-codex-lore h2').inner_text() != name
            self.tap('.at-codex-lore [aria-label="下一张"]')
            self.wait('codex-pose', 'drawer')
            self.wait('codex-pose', 'front')
        self.p.wait_for_timeout(500)
        self.checkpoint('codex-detail', True, True)
        rot_sel = '.at-codex [aria-label="旋转牌面"]' if self.mobile else '.at-codex-lore [aria-label="翻转牌面"]'
        self.tap(rot_sel)
        self.wait('codex-pose', 'back')
        if self.mobile:
            self.tap('.at-codex-back')
        assert search.input_value() == 'e'
        assert strip.locator('[aria-pressed=true]').inner_text() == pressed
        # On desktop the combined meanings reflow changes the grid height.
        # The browser clamps to the new maximum when the new text is shorter.
        maximum = grid.evaluate('e=>e.scrollHeight-e.clientHeight')
        expected = scroll if self.mobile else min(scroll, maximum)
        assert grid.evaluate('e=>e.scrollTop') == expected
        self.data['restoredScroll'] = expected
        self.wait('drawn', 0)
        self.home()

    def ritual(self, shuffle_only=False):
        self.open_station('ritual')
        self.checkpoint('question')
        self.tap('.at-inquiry')
        self.p.locator('.at-inquiry').fill('周末去看海，旅途会怎样？')
        self.tap('.at-veil-actions .primary')
        self.wait('phase', 'select')
        self.p.wait_for_timeout(600)
        self.tap('.at-formation')
        if self.w <= 360:
            assert self.p.locator('.at-spread-index').evaluate("e=>getComputedStyle(e).gridTemplateColumns.split(' ').length") == 2
        self.checkpoint('spread-index')
        self.tap('.at-spread-index [aria-current=true]')
        self.swipe(self.w*.78, self.h*.4, -self.w*.55, 2)
        assert '处境' in self.p.locator('.at-formation').inner_text()
        self.checkpoint('select')
        self.stage.evaluate("""e => {
          window.beats = []
          new MutationObserver(() => {
            const value = e.dataset.shuffleBeat || e.dataset.phase
            if (value !== beats.at(-1)?.[0]) beats.push([value,performance.now()])
          }).observe(e,{attributes:true, attributeFilter:['data-phase','data-shuffle-beat']})
        }""")
        self.tap('.at-veil-actions .primary')
        self.wait('shuffle-beat', 'consecrate')
        self.wait('bgm-state', 'ducked')
        self.wait('shuffle-beat', 'split')
        self.p.wait_for_timeout(760)
        assert not self.p.locator('.at-whisper, .at-progress').count()
        assert self.p.evaluate('Math.abs(song.volume-.16)<.001')
        self.checkpoint('shuffle-split', True, True)
        self.wait('shuffle-beat', 'orbit')
        self.wait('phase', 'pick')
        beats = self.p.evaluate('beats')
        assert [x[0] for x in beats] == ['consecrate', 'split', 'orbit', 'pick'], beats
        times = [round(t-beats[0][1]) for _, t in beats]
        self.data['beatMs'] = times
        assert all(abs(t-target) < 125 for t, target in zip(times, [0,1650,3550,5400])), times
        self.wait('bgm-state', 'playing')
        self.p.wait_for_timeout(750)
        self.checkpoint('pick', True, True)
        if shuffle_only:
            return
        if self.mobile:
            prompt = self.p.locator('.at-progress').bounding_box()
            fan = self.stage.evaluate("e=>parseFloat(e.style.getPropertyValue('--fan-top'))")
            assert prompt['y'] + prompt['height'] < fan
            self.p.touchscreen.tap(self.w/2, fan + 42)
        else:
            self.p.touchscreen.tap(self.w/2, self.h*.49)
        self.wait('drawn', 1)
        self.tap('.at-actions button')
        self.wait('drawn', 0)
        self.p.wait_for_timeout(500)
        for i in range(3):
            self.tap('.at-pick-next')
            self.wait('drawn', i+1)
        self.wait('phase', 'reveal')
        self.p.wait_for_timeout(700)
        self.checkpoint('reveal', clearance=True)
        self.p.get_by_text('全部翻开', exact=True).tap()
        self.wait('revealed', 3)
        self.wait('expanded', 'true', 70000)
        self.wait('bgm-state', 'ducked')
        self.reading()
        self.wait('station', 'overview')
        self.open_station('ritual')
        self.p.locator('.at-inquiry').fill('明天适合散步吗？')
        self.tap('.at-veil-actions .primary')
        self.tap('.at-veil-actions .primary')
        self.wait('shuffle-beat', 'consecrate')
        self.tap('.at-shuffle button')
        self.wait('phase', 'pick', 1200)
        self.p.wait_for_timeout(600)
        self.tap('.at-pick-next')
        self.wait('drawn', 1)
        self.home()

    def reading(self):
        self.p.wait_for_timeout(850)
        cue = self.p.locator('.at-subtitle-cue')
        if self.p.locator('.at-caret').count():
            cue.tap()
        cue.tap()
        select = self.p.locator('.at-beat-choice select')
        assert select.input_value() == '1'
        if self.p.locator('.at-caret').count():
            cue.tap()
        self.p.wait_for_timeout(950)
        self.checkpoint('reading', True)
        # A short oracle response may fit. Exercise the scroll path again
        # at accessible large print without changing any reading content.
        large = self.p.add_style_tag(content='.at-dialogue-body p { font-size: 44px !important }')
        self.scroll('.at-dialogue-body')
        assert self.p.locator('.at-dialogue-body').evaluate('e=>e.scrollTop>0')
        assert select.input_value() == '1'
        large.evaluate('el=>el.remove()')
        if self.w <= 620:
            assert select.is_visible()
            select.select_option('2')
            assert select.input_value() == '2'
        for _ in range(32):
            if not cue.count():
                break
            cue.tap()
        self.p.wait_for_timeout(950)
        self.checkpoint('finale', True)
        controls = self.p.locator('.at-finale .at-dialogue-controls button')
        assert controls.count() == 4
        if self.w <= 620:
            points = controls.evaluate_all('els=>els.map(e=>[e.offsetLeft,e.offsetTop])')
            assert len({x for x,y in points}) == len({y for x,y in points}) == 2
        controls.get_by_text('全文', exact=True).tap()
        self.wait('full-scroll', 'true')
        self.checkpoint('full')
        self.scroll('.at-full-scroll .at-scroll')
        assert self.p.locator('.at-full-scroll .at-scroll').evaluate('e=>e.scrollTop>0 || e.scrollHeight<=e.clientHeight')
        for text, ext in [('保存文本', 'txt'), ('保存长图', 'png')]:
            print(self.size, 'export', ext, flush=True)
            with self.p.expect_download(timeout=30000) as output:
                self.p.get_by_text(text, exact=True).tap()
            file = output.value
            assert file.suggested_filename.endswith('.'+ext) and file.path().stat().st_size > 100
            self.data[ext+'Bytes'] = file.path().stat().st_size
        self.tap('[aria-label="关闭全文"]')
        self.wait('full-scroll', 'false')
        controls.get_by_text('离席', exact=True).tap()

    def stations(self):
        self.open_station('daily')
        self.tap('.at-oracle button')
        self.wait('revealed', 1)
        self.p.wait_for_timeout(1250)
        self.checkpoint('daily', True, True)
        self.scroll('.at-daily-meaning')
        self.wait('drawn', 1)
        self.home()
        self.open_station('yesno')
        self.checkpoint('balance', clearance=True)
        self.p.locator('.at-inquiry').fill('明天去图书馆吗？')
        self.tap('.at-veil-actions .primary')
        self.wait('bgm-state', 'ducked')
        self.wait('expanded', 'true', 70000)
        self.tap('.at-dialogue-close')
        self.wait('bgm-state', 'playing')
        self.p.wait_for_timeout(1700)
        self.checkpoint('yesno', True, True)
        self.home()
        self.open_station('journal')
        entries = self.p.locator('.journal-index button')
        assert entries.count() >= 2
        entries.last.focus()
        self.p.wait_for_timeout(950)
        self.checkpoint('journal', True, True)
        self.tap('.journal-controls .read')
        assert self.p.locator('.journal-scroll h3').count() >= 3
        self.scroll('.journal-scroll')
        assert self.p.locator('.journal-scroll').evaluate('e=>e.scrollTop>0 || e.scrollHeight<=e.clientHeight')
        self.tap('[aria-label="合上长文"]')
        self.wait('station', 'journal')
        assert self.p.evaluate('plays===2 && song.currentTime>5')
        self.data['audio'] = self.p.evaluate('({plays,seconds:+song.currentTime.toFixed(2),duration:+song.duration.toFixed(2)})')
        self.home()
        assert set(self.data['visited']) == set(DESTINATIONS)
        assert not self.data['errors'], self.data['errors']
        assert all(status == 200 for _, status in self.data['api']), self.data['api']

    def run(self, shuffle_only=False):
        try:
            if shuffle_only:
                self.p.goto(URL, wait_until='domcontentloaded')
                self.wait('stage', '1', 30000)
                self.ritual(shuffle_only=True)
                assert not self.data['errors']
                return self.data
            self.overview()
            self.codex()
            self.ritual()
            self.stations()
        except Exception:
            self.p.screenshot(path=OUT / f'failed-{self.size}.png')
            print(self.stage.evaluate('e=>[e.dataset,e.innerText]'), self.data, flush=True)
            raise
        finally:
            self.ctx.close()
        return self.data


def resilience(playwright):
    """Extra checks in fresh contexts without creating more oracle records."""
    results = {}
    browser = playwright.chromium.launch(channel='chrome', headless=True,
        args=['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'])
    try:
        tour = Tour(browser, '390x844')
        p = tour.p
        p.emulate_media(reduced_motion='reduce')
        p.goto(URL, wait_until='domcontentloaded')
        tour.wait('stage', '1', 30000)
        tour.open_station('ritual')
        tour.wait('bgm-state', 'playing')
        p.wait_for_function('song.readyState >= 3 && song.currentTime > 0')
        p.evaluate('song.currentTime = song.duration - .48')
        p.wait_for_function('!song.seeking && song.currentTime > 98')
        p.wait_for_function('song.currentTime < 2 && !song.paused')
        assert p.evaluate('plays === 1')
        results['nativeLoop'] = True
        p.evaluate("""() => {
          const gl = document.querySelector('.at-stage canvas').getContext('webgl2')
          window.loss = gl.getExtension('WEBGL_lose_context')
          loss.loseContext()
        }""")
        tour.wait('bgm-state', 'paused')
        assert p.evaluate('song.paused')
        p.wait_for_timeout(300)
        p.evaluate('loss.restoreContext()')
        tour.wait('bgm-state', 'playing')
        p.wait_for_function('!song.paused')
        results['contextRestore'] = True
        p.evaluate("""() => {
          window.visibility = []
          document.addEventListener('visibilitychange', () => visibility.push([document.hidden, song.paused]))
        }""")
        # Headless Chrome keeps its virtual tabs visible. Drive only the
        # visibility signal here while observing the real, playing MP3.
        p.evaluate("""() => {
          Object.defineProperty(document,'hidden',{value:true, configurable:true})
          document.dispatchEvent(new Event('visibilitychange'))
        }""")
        tour.wait('bgm-state', 'paused')
        assert p.evaluate('song.paused')
        p.evaluate("""() => {
          delete document.hidden
          document.dispatchEvent(new Event('visibilitychange'))
        }""")
        tour.wait('bgm-state', 'playing')
        results['simulatedVisibility'] = p.evaluate('visibility')
        assert [True, True] in results['simulatedVisibility'] and not p.evaluate('song.paused')
        p.locator('.at-inquiry').fill('测试')
        tour.tap('.at-veil-actions .primary')
        tour.tap('.at-veil-actions .primary')
        tour.wait('phase', 'pick', 1000)
        tour.tap('.at-pick-next')
        tour.wait('drawn', 1)
        results['reducedMotion'] = True
        tour.home()
        tour.open_station('codex')
        tour.cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {'top': 47, 'bottom': 34}})
        p.wait_for_timeout(350)
        top = p.locator('.at-top').bounding_box()
        sheet = p.locator('.at-codex').bounding_box()
        assert top['y'] >= 47 and sheet['y'] + sheet['height'] <= 810
        results['safeArea'] = [top['y'], 844 - sheet['y'] - sheet['height']]
        tour.tap('.at-codex input')
        p.set_viewport_size(dict(width=390, height=490))
        p.locator('.at-codex input').fill('宝剑')
        p.wait_for_timeout(300)
        tour.checkpoint('compact')
        grid = p.locator('.at-codex-list')
        results['compactGrid'] = grid.evaluate('el=>el.clientHeight')
        assert results['compactGrid'] >= 132
        assert p.locator('.at-index button').count() == 14
        tour.tap('[aria-label="静音"]')
        p.reload(wait_until='domcontentloaded')
        tour.wait('stage', '1', 30000)
        tour.tap('.at-codex input')
        tour.wait('bgm-state', 'muted')
        assert p.evaluate('plays === 0')
        results['persistedMute'] = True
        assert not tour.data['errors'], tour.data
    finally:
        browser.close()

    browser = playwright.chromium.launch(channel='chrome', headless=True, args=['--disable-webgl'])
    try:
        tour = Tour(browser, '320x568')
        p = tour.p
        p.goto(URL, wait_until='domcontentloaded')
        tour.wait('stage', 'fallback', 20000)
        for station in ['codex', 'daily', 'yesno', 'ritual']:
            tour.open_station(station)
            if station == 'ritual':
                p.locator('.at-inquiry').fill('回看')
                tour.tap('.at-veil-actions .primary')
                tour.tap('.at-veil-actions .primary')
                tour.wait('phase', 'pick')
            tour.checkpoint('fallback-' + station)
            img = p.locator('.at-static img').last.bounding_box()
            panel = tour.stage.evaluate("e=>parseFloat(e.style.getPropertyValue('--panel-top'))")
            assert img['y'] + img['height'] <= panel - 20
            tour.home()
        p.evaluate("""localStorage.setItem('tarot_journal_v1', JSON.stringify([{
          id:'legacy', question:'旧页', spreadNameCn:'旧牌阵', cards:[], interpretation:'旧版释义'
        }]))""")
        p.goto(URL + '/journal', wait_until='domcontentloaded')
        tour.wait('stage', 'fallback')
        tour.tap('.journal-static .journal-index button')
        assert '旧版释义' in p.locator('.journal-static').inner_text()
        results['legacyJournal'] = True
        results['fallback'] = tour.data['visited']
        assert not tour.data['errors'], tour.data
    finally:
        browser.close()
    print(json.dumps(results, ensure_ascii=False))
    (OUT / 'resilience.json').write_text(json.dumps(results, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--size', choices=SIZES, action='append')
    parser.add_argument('--shuffle-only', action='store_true', help='time the full shuffle without creating a reading')
    parser.add_argument('--resilience', action='store_true', help='exercise session lifecycle and fallback only')
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    results = {}
    with sync_playwright() as playwright:
        if args.resilience:
            return resilience(playwright)
        browser = playwright.chromium.launch(channel='chrome', headless=True,
            args=['--window-size=1440,1180', '--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'])
        try:
            for size in args.size or SIZES:
                results[size] = Tour(browser, size).run(args.shuffle_only)
                print(json.dumps(results[size], ensure_ascii=False), flush=True)
        finally:
            browser.close()
    report = 'timing.json' if args.shuffle_only else ('partial.json' if args.size else 'report.json')
    (OUT / report).write_text(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
