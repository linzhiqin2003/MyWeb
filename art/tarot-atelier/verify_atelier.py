"""End-to-end Playwright verification & WebGL performance benchmark for ARCANA 3D Candlelit Atelier."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "art" / "tarot-atelier" / "verify-screenshots"
OUT_DIR.mkdir(parents=True, exist_ok=True)
BASE_URL = os.environ.get("TAROT_TEST_URL", "http://127.0.0.1:4173")


def measure_fps(page, duration_ms: int = 2000) -> dict:
    return page.evaluate(
        """(dur) => new Promise((resolve) => {
            const deltas = [];
            let last = performance.now();
            const start = last;
            function step(now) {
                deltas.push(now - last);
                last = now;
                if (now - start < dur) {
                    requestAnimationFrame(step);
                } else {
                    const valid = deltas.slice(2);
                    const avg = valid.reduce((a, b) => a + b, 0) / Math.max(1, valid.length);
                    const sorted = [...valid].sort((a, b) => a - b);
                    const p95 = sorted[Math.floor(sorted.length * 0.95)] || avg;
                    resolve({
                        frames: valid.length,
                        avgMs: Number(avg.toFixed(2)),
                        p95Ms: Number(p95.toFixed(2)),
                        fps: Number((1000 / Math.max(1, avg)).toFixed(1)),
                    });
                }
            }
            requestAnimationFrame(step);
        })""",
        duration_ms,
    )


def get_stage_metrics(page) -> dict:
    return page.evaluate(
        """() => {
            const el = document.querySelector('.at-stage');
            if (!el) return null;
            return {
                ready: el.getAttribute('data-ready'),
                station: el.getAttribute('data-station'),
                stage: el.getAttribute('data-stage'),
                quality: el.getAttribute('data-quality'),
                drawCalls: Number(el.getAttribute('data-draw-calls') || 0),
                triangles: Number(el.getAttribute('data-triangles') || 0),
                fps: Number(el.getAttribute('data-fps') || 0),
                loadedAssets: Number(el.getAttribute('data-loaded-assets') || 0),
                scrollWidth: document.documentElement.scrollWidth,
                clientWidth: document.documentElement.clientWidth,
            };
        }"""
    )


def check_no_blur_over_canvas(page) -> list[str]:
    return page.evaluate(
        """() => {
            const bad = [];
            for (const el of document.querySelectorAll('body *')) {
                const st = getComputedStyle(el);
                const bf = st.backdropFilter || st.webkitBackdropFilter || '';
                if (bf && bf !== 'none' && bf.includes('blur')) {
                    bad.push(`${el.tagName}.${el.className}: ${bf}`);
                }
            }
            return bad;
        }"""
    )


def run() -> int:
    report = {
        "url": BASE_URL,
        "consoleErrors": [],
        "pageErrors": [],
        "metrics": {},
        "perf": {},
        "blurViolations": [],
        "overflowViolations": [],
        "screenshots": [],
    }

    with sync_playwright() as p:
        browser = p.chromium.launch(
            channel="chrome",
            headless=True,
            args=[
                "--use-gl=angle",
                "--use-angle=metal",
                "--enable-webgl",
                "--ignore-gpu-blocklist",
            ],
        )

        # Desktop 1280x800
        context = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=2)
        page = context.new_page()
        page.on(
            "console", lambda m: report["consoleErrors"].append(m.text) if m.type == "error" else None
        )
        page.on("pageerror", lambda e: report["pageErrors"].append(str(e)))

        page.goto(f"{BASE_URL}/tarot", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_selector('.at-stage[data-ready="true"]', timeout=25000)
        # Wait for all 8 GLB assets to finish background streaming
        page.wait_for_function(
            """() => {
                const el = document.querySelector('.at-stage');
                return el && Number(el.getAttribute('data-loaded-assets') || 0) >= 8;
            }""",
            timeout=25000,
        )
        page.wait_for_timeout(1200)

        m_overview = get_stage_metrics(page)
        report["metrics"]["overview_1280"] = m_overview
        if m_overview and m_overview["scrollWidth"] > m_overview["clientWidth"]:
            report["overflowViolations"].append({"viewport": "1280x800", **m_overview})
        report["blurViolations"] = check_no_blur_over_canvas(page)

        shot = OUT_DIR / "verify-overview-1280.png"
        page.screenshot(path=str(shot))
        report["screenshots"].append(str(shot))

        # FPS benchmark: normal & 4x CPU throttling
        report["perf"]["normal_1280"] = measure_fps(page, 2000)
        cdp = context.new_cdp_session(page)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        page.wait_for_timeout(400)
        report["perf"]["cpu4x_1280"] = measure_fps(page, 2000)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})

        # Visit Ritual route -> select 3-card spread -> shuffle -> pick -> reveal
        page.goto(f"{BASE_URL}/tarot/ritual", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_selector('.at-stage[data-ready="true"]', timeout=20000)
        page.wait_for_timeout(900)
        shot = OUT_DIR / "verify-ritual-spread-1280.png"
        page.screenshot(path=str(shot))
        report["screenshots"].append(str(shot))

        # Click three-card spread if visible
        three_btn = page.locator("button", has_text="时间之河").first
        if three_btn.count() > 0:
            three_btn.click()
            page.wait_for_timeout(400)
            q_input = page.locator('input[type="text"]').first
            if q_input.count() > 0:
                q_input.fill("接下来的创意项目该如何推进？")
                start_btn = page.locator("button", has_text="开始仪式").first
                if start_btn.count() > 0:
                    start_btn.click()
                    page.wait_for_timeout(2400)
                    shot = OUT_DIR / "verify-ritual-pick-1280.png"
                    page.screenshot(path=str(shot))
                    report["screenshots"].append(str(shot))
                    report["metrics"]["ritual_pick_1280"] = get_stage_metrics(page)

        # Daily station
        page.goto(f"{BASE_URL}/tarot/daily", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_selector('.at-stage[data-ready="true"]', timeout=20000)
        page.wait_for_timeout(1200)
        shot = OUT_DIR / "verify-daily-1280.png"
        page.screenshot(path=str(shot))
        report["screenshots"].append(str(shot))
        report["metrics"]["daily_1280"] = get_stage_metrics(page)

        # Yes/No station
        page.goto(f"{BASE_URL}/tarot/yesno", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_selector('.at-stage[data-ready="true"]', timeout=20000)
        page.wait_for_timeout(1200)
        shot = OUT_DIR / "verify-yesno-1280.png"
        page.screenshot(path=str(shot))
        report["screenshots"].append(str(shot))
        report["metrics"]["yesno_1280"] = get_stage_metrics(page)

        # Codex station
        page.goto(f"{BASE_URL}/tarot/codex", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_selector('.at-stage[data-ready="true"]', timeout=20000)
        page.wait_for_timeout(1400)
        shot = OUT_DIR / "verify-codex-1280.png"
        page.screenshot(path=str(shot))
        report["screenshots"].append(str(shot))
        report["metrics"]["codex_1280"] = get_stage_metrics(page)

        # Journal station
        page.goto(f"{BASE_URL}/tarot/journal", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_selector('.at-stage[data-ready="true"]', timeout=20000)
        page.wait_for_timeout(1200)
        shot = OUT_DIR / "verify-journal-1280.png"
        page.screenshot(path=str(shot))
        report["screenshots"].append(str(shot))
        report["metrics"]["journal_1280"] = get_stage_metrics(page)

        context.close()

        # Responsive viewports: 768x1024, 390x844, 320x568
        for name, w, h, path in [
            ("tablet_768", 768, 1024, "/tarot"),
            ("mobile_390", 390, 844, "/tarot/ritual"),
            ("mobile_320", 320, 568, "/tarot"),
        ]:
            ctx = browser.new_context(
                viewport={"width": w, "height": h}, device_scale_factor=2, is_mobile=(w < 700)
            )
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: report["pageErrors"].append(f"[{name}] {e}"))
            pg.goto(f"{BASE_URL}{path}", wait_until="domcontentloaded", timeout=25000)
            pg.wait_for_selector('.at-stage[data-ready="true"]', timeout=25000)
            pg.wait_for_timeout(1400)
            m = get_stage_metrics(pg)
            report["metrics"][name] = m
            if m and m["scrollWidth"] > m["clientWidth"]:
                report["overflowViolations"].append({"viewport": name, **m})
            shot = OUT_DIR / f"verify-{name}.png"
            pg.screenshot(path=str(shot))
            report["screenshots"].append(str(shot))
            if name == "mobile_390":
                report["perf"]["mobile_390"] = measure_fps(pg, 1800)
            ctx.close()

        browser.close()

    out_json = OUT_DIR / "report.json"
    out_json.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if report["pageErrors"] or report["overflowViolations"] else 0


if __name__ == "__main__":
    sys.exit(run())
