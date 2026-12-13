"""Run after vite build. Serve the production bundle with gated, complete NDJSON records."""
import argparse
import json
import math
import statistics
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2] / "frontend"
CATALOG = json.loads((ROOT / "src/data/tarotFallback.json").read_text())
CARDS = CATALOG["cards"]
DECK = [CARDS[i] for i in (18, 23, 17, 41, 14, 28, 6, 62, 10, 19, 7, 58, 20)]
SIZES = [(1280, 800), (768, 1024), (390, 844), (320, 568)]
OPENING = "月光落在水面上，先看看那两只相对的杯子。"


def records(payload):
    cards = payload["cards"]
    links = []
    if len(cards) == 10:
        links = [("contrast", [0, 1]), ("bridge", [2, 4, 9]), ("contrast", [6, 7])]
    elif len(cards) == 3:
        links = [("echo", [0, 2])]
    links = [dict(kind=k, card_indices=ids) for k, ids in links]
    stats = dict(major=sum(c["name"] in {x["name"] for x in CARDS[:22]} for c in cards), dominant=None)
    beats = [dict(cardIndex=i, text="在这张牌上，先留意靠近水面的那一点光。", emotion="observe",
                  linksTo=[], weight=.5) for i in range(len(cards))]
    connections = [dict(**link, text="它们在同一道月光下相遇了。") for link in links]
    cinema = dict(opening=OPENING, beats=beats, connections=connections, synthesis="给自己一点时间。",
                  closing="等到天亮，再看一看。")
    folio = dict(overview=OPENING, card_notes=[dict(text=b["text"], position_cn=c["position_cn"])
                                               for c, b in zip(cards, beats)], action_anchors=["记下这束光。"])
    result = dict(schema=3, schema_version=3, source="ai", diagnostics=stats, cinema=cinema, folio=folio,
                  **cinema, summary=OPENING, reading_id=None, receipt="test", followups=[], suggestions=[],
                  clarifier_suggestion=dict(card_indices=[0]), tone="serene",
                  verdict="conditional" if payload["mode"] == "yesno" else "")
    yield "diagnostics", dict(**stats, invocation=dict(links=links))
    yield "opening", OPENING
    for beat in beats:
        yield "beats", beat
    for link in connections:
        yield "connections", link
    if len(cards) > 1:
        yield "synthesis", cinema["synthesis"]
    yield "closing", cinema["closing"]
    yield "folio", folio
    yield "done", result


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/tarot"):
            self.path = "/index.html"
        if self.path.startswith("/api/tarot/"):
            return self.send({"cards": DECK, "spreads": CATALOG["spreads"],
                              "daily": dict(card=CARDS[17], date="2026-12-13", reversed=False)}
                             [self.path.split("/")[3]])
        if self.path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        super().do_GET()

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        route = self.path.split("/")[3]
        if route == "commit":
            self.server.commits += 1
            return self.send(dict(reading_id=self.server.commits))
        if route == "followup":
            time.sleep(.95)
            return self.send(dict(followups=[dict(**data, text="明早再来看看。")]))
        if route == "clarify":
            self.server.clarify.wait(8)
            card = next(c for c in CARDS if c["name"] == data["card"]["name"])
            return self.send(dict(clarifier=dict(card={**card, **data["card"]}, card_indices=[0],
                                                 text="看，它落在这里。")))
        assert route == "divine-stream"
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson")
        self.end_headers()
        for i, (key, value) in enumerate(records(data)):
            if i == 1:
                if data["mode"] in ("daily", "yesno"):
                    time.sleep(2.9)
                else:
                    self.server.opening.wait(18)
            if i == 2:
                self.server.rest.wait(18)
            row = json.dumps(dict(seq=i, event=key, data=value), ensure_ascii=False) + "\n"
            try:
                self.wfile.write(row.encode())
                self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                break


# Count actual WebGL submissions of the invocation programs in each rendered
# frame. Additionally retain total draws including scenery/frustum changes.
PROBE = """
const origRandom = Math.random;
document.addEventListener('click', event=>{
  if(event.target.closest('button')?.innerText.includes('启烛起阵')){
    Math.random=()=>.999999;
    setTimeout(()=>Math.random=origRandom,0);
  } else if(event.target.closest('.at-pick-next')){
    const reversed=document.querySelector('.at-stage').dataset.drawn==='1';
    Math.random=()=>reversed ? .16 : .84;
    setTimeout(()=>Math.random=origRandom,0);
  }
},true);
const proto=WebGL2RenderingContext.prototype, marked=new WeakSet(), shaders=new WeakSet();
let extra=false, calls=0, effects=0;
for(const key of ['shaderSource','attachShader','useProgram','drawElements','drawArrays',
                   'drawElementsInstanced','drawArraysInstanced']){
  const old=proto[key];
  proto[key]=function(){
    const args=arguments;
    if(key==='shaderSource'){if(args[1].includes('uWeave'))shaders.add(args[0])}
    else if(key==='attachShader'){if(shaders.has(args[1]))marked.add(args[0])}
    else if(key==='useProgram') extra=marked.has(args[0]);
    else {calls++; if(extra)effects++;}
    return old.apply(this,args)
  }
}
window.framesLog=[];
function frame(t){
  const root=document.querySelector('.at-stage');
  if(root && root.dataset.ready==='true'){
    const d=root.dataset;
    window.framesLog.push([t,d.phase,d.invocationAct||'',calls,effects,d.invocationMode]);
  }
  calls=effects=0;
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame);
"""


def companion_metrics(page):
    rows = page.evaluate("framesLog")
    intervals = [b[0] - a[0] for a, b in zip(rows, rows[1:])]
    return dict(frames=len(intervals), fps=round(1000/statistics.mean(intervals), 2),
                p95=round(sorted(intervals)[math.ceil(.95*len(intervals))-1], 2),
                peak=max(r[3] for r in rows), drawDelta=max(r[4] for r in rows))


def metrics(page):
    rows = page.evaluate("framesLog")
    invocation = [r for r in rows if r[1] == "invoke"]
    intervals = [b[0] - a[0] for a, b in zip(invocation, invocation[1:])]
    baseline = max(r[3] for r in rows if r[1] == "reveal")
    peak = max(r[3] for r in invocation)
    return dict(frames=len(intervals), fps=round(1000/statistics.mean(intervals), 2),
                p95=round(sorted(intervals)[math.ceil(.95*len(intervals))-1], 2),
                drawDelta=max(r[4] for r in invocation), netPeakDelta=peak-baseline, revealPeak=baseline, invokePeak=peak,
                side=float(page.locator("main.at-stage").get_attribute("data-invoke-side")),
                bottom=float(page.locator("main.at-stage").get_attribute("data-invoke-bottom")))


def exercise(browser, server, size, out, cases):
    w, h = size
    page = browser.new_page(viewport=dict(width=w, height=h), device_scale_factor=1,
                            has_touch=w < 1024, reduced_motion="no-preference")
    page.set_default_timeout(15000)
    page.add_init_script(PROBE)
    errors, overflow = [], []
    page.on("console",lambda m: print(m.text,flush=True) if "ARCANA WebGL" in m.text or m.type=="error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    cdp = page.context.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    base = "http://127.0.0.1:%s/tarot/" % server.server_port
    report = dict(errors=errors, overflow=overflow)

    def check(stage):
        issues = page.evaluate("""() => {
          const bad=[];
          if(document.documentElement.scrollWidth>innerWidth) bad.push('document');
          for(const e of document.querySelectorAll('button,select,.at-invoke p,.at-dialogue-inner,.at-oracle')){
            const r=e.getBoundingClientRect();
            if(!r.width || e.closest('[inert],.at-fade-leave-active,.at-scroll')) continue;
            if(r.left<-.5||r.right>innerWidth+.5||r.top<-.5||r.bottom>innerHeight+.5)bad.push(e.className||e.tagName)
          }
          return bad
        }""")
        if issues:
            overflow.append([stage, issues])

    def shoot(name):
        if args.measure_only:
            return
        page.screenshot(path=out / f"{w}-{name}.png")

    def button(name):
        page.get_by_role("button", name=name, exact=True).click()

    def wait(selector):
        page.locator(selector).first.wait_for(state="visible")

    def enter(station):
        page.goto(base+station, wait_until="domcontentloaded")
        page.wait_for_load_state("networkidle")
        wait('.at-stage[data-stage="1"]')
        assert not errors, errors

    def ritual(case):
        cross = case == "cross"
        slow = case == "slow"
        reduced = case == "reduced"
        server.opening.clear() if slow or case in ("context", "timeout", "background") else server.opening.set()
        server.rest.clear() if slow else server.rest.set()
        server.clarify.clear()
        page.emulate_media(reduced_motion="reduce" if reduced else "no-preference")
        before = server.commits
        if not page.url.endswith("ritual"):
            enter("ritual")
        else:
            button("收起字幕赏牌")
            button("再问一次")
        button("只在心里默念")
        if cross:
            page.locator(".at-formation").click()
            page.locator(".at-spread-index button").filter(has_text="凯尔特").click()
        button("启烛起阵")
        if not reduced:
            page.locator(".at-shuffle button").click()
        page.evaluate("framesLog.length=0")
        for _ in range(10 if cross else 3):
            page.locator(".at-pick-next").click()
        button("全部翻开")
        wait(".at-invoke")
        assert page.locator(".at-stage").get_attribute("data-invocation-mode") == ("C" if cross else "B")
        check(case)
        if case == "background":
            wait('[data-invocation-act="2"]')
            # Playwright keeps its headless tabs visible, even when a second
            # tab is frontmost. Drive Page Visibility while real rAF continues.
            page.evaluate("""() => {
              Object.defineProperty(document,'hidden',{configurable:true,value:true})
              document.dispatchEvent(new Event('visibilitychange'))
            }""")
            server.opening.set()
            wait(".at-invoke button")
            page.wait_for_timeout(3200)
            assert page.locator(".at-stage").get_attribute("data-invocation-act")=="2"
            page.evaluate("""() => {
              delete document.hidden
              document.dispatchEvent(new Event('visibilitychange'))
            }""")
            page.wait_for_timeout(150)
            assert page.locator(".at-stage").get_attribute("data-invocation-act")=="2"
        elif case == "context":
            wait('[data-invocation-act="2"]')
            page.evaluate("""() => {
              const canvas=document.querySelector('canvas');
              window.loss=canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
              loss.loseContext()
            }""")
            page.wait_for_timeout(320)
            server.opening.set()
            wait(".at-invoke button")
            page.wait_for_timeout(350)
            assert page.locator(".at-stage").get_attribute("data-invocation-act")=="2"
            page.evaluate("loss.restoreContext()")
        elif case == "timeout":
            wait('[data-invocation-act="hold"]')
            wait('.at-dialogue[data-beat="opening"]')
            assert "离线牌典参考" in page.locator(".at-dialogue-speaker").inner_text()
            server.opening.set()
            assert server.commits == before
            report[case] = True
            return
        elif slow:
            wait('[data-invocation-act="hold"]')
            assert not page.locator(".at-invoke button").count()
            page.wait_for_timeout(500)
            if w == 1280:
                shoot("invoke-living-hold")
            server.opening.set()
        elif case == "skip":
            wait(".at-invoke button")
            page.locator(".at-invoke button").click()
        elif not reduced:
            wait('[data-invocation-act="2"]')
            page.wait_for_timeout(4160 if cross else 2160)
            check(case+" climax")
            if not cross:
                shoot("invoke-act2-climax" if w==1280 else "invoke-climax")
            elif w == 1280:
                shoot("invoke-c-mode-celtic")
        wait('.at-dialogue[data-beat="opening"]')
        report[case] = metrics(page) if case not in ("context", "background") else True
        print(w,case,report[case],flush=True)
        if slow:
            assert page.locator(".at-beat-choice").inner_text().strip().startswith("序言")
            page.keyboard.press("Space")
            page.keyboard.press("Space")
            page.wait_for_timeout(980)
            server.rest.set()
            wait('.at-dialogue[data-beat="card"]')
        else:
            assert page.locator(".at-dialogue-body").inner_text() == OPENING
        page.wait_for_timeout(400)
        check(case+" landing")
        assert server.commits == before+1
        if case=="fast":
            if w==1280:
                shoot("invoke-landing-opening")
            button("全文")
            button("再问一句（余 3 次）")
            page.get_by_label("追问", exact=True).fill("还有什么细节？")
            page.evaluate("framesLog.length=0")
            button("问牌")
            wait(".at-turn")
            report["followup"] = companion_metrics(page)
            check("followup")
            button("补抽一张")
            page.get_by_label("补牌位置").select_option("0")
            page.evaluate("framesLog.length=0")
            button("请你代抽")
            wait(".at-shuffle")
            page.wait_for_timeout(2050)
            check("clarifier")
            if w==1280:
                shoot("clarifier-surge")
            server.clarify.set()
            wait('.at-dialogue[data-beat="clarifier"]')
            report["clarifier"] = companion_metrics(page)
            check("clarifier landing")
    try:
        for case in cases:
            if case in ("fast","slow","cross","reduced","skip","context","timeout","background"):
                ritual(case)
            else:
                page.emulate_media(reduced_motion="no-preference")
                enter(case)
                if case == "daily":
                    button("翻开今日之牌")
                    wait(".at-daily-meaning")
                    page.evaluate("framesLog.length=0")
                    button("请神谕解读今日")
                else:
                    page.locator(".at-inquiry").fill("明天要出发吗？")
                    page.evaluate("framesLog.length=0")
                    button("求问")
                page.wait_for_timeout(1700)
                check(case+" waiting")
                assert not page.locator(".at-dialogue").count()
                wait('.at-dialogue[data-beat="opening"]')
                check(case+" reading")
                if case=="yesno":
                    assert "看条件" in page.locator(".at-dialogue-badge").inner_text()
                report[case] = companion_metrics(page)
        assert not errors and not overflow, report
        for name in ("fast","cross","slow","reduced","skip"):
            if name in report:
                m=report[name]
                assert m["drawDelta"] == (0 if name in ("reduced","skip") else 3), m
                assert m["netPeakDelta"] <= 3, m
                assert m["side"]>=17.99 and m["bottom"]>=20.99, m
    except Exception:
        print(page.locator("body").inner_text(), errors, overflow, flush=True)
        page.screenshot(path=f"/tmp/arcana-{w}-failure.png")
        raise
    finally:
        page.close()
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--measure-only",action="store_true")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--width", nargs="+", type=int, default=[s[0] for s in SIZES])
    parser.add_argument("--cases", nargs="+", default=["fast","slow","cross","skip","reduced","yesno","daily"])
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(ROOT/"dist"))) as server:
        server.opening,server.rest,server.clarify = threading.Event(),threading.Event(),threading.Event()
        server.commits=0
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome",headless=True,
                args=["--use-gl=angle","--use-angle=metal","--enable-webgl","--ignore-gpu-blocklist"])
            for size in SIZES:
                if size[0] not in args.width:
                    continue
                result = exercise(browser,server,size,args.out,args.cases)
                (args.out/f"{size[0]}-results.json").write_text(json.dumps(result,indent=2))
            browser.close()
        server.shutdown()
