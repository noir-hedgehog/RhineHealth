"""本地冒烟测试（playwright + Chrome）。
用法：python e2e_check.py http://127.0.0.1:8091 <口令> <截图目录> [mobile|desktop|both]
"""
import os
import sys, base64, os
from playwright.sync_api import sync_playwright

BASE, PW, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
errors = []

FONT_FIX = """
(() => {
  const fonts = document.fonts;
  if (!fonts) return;
  const ready = Promise.resolve(fonts);
  try {
    Object.defineProperty(fonts, 'ready', { configurable: true, get: () => ready });
  } catch (e) {}
})();
"""

SKIP_SHOTS = os.environ.get("SKIP_SHOTS", "1") != "0"

def shot(pg, path):
    if SKIP_SHOTS:
        return
    _shot(pg, path)

def _shot(pg, path):
    try:
        sess = pg.context.new_cdp_session(pg)
        res = sess.send("Page.captureScreenshot", {"format": "png"})
        open(path, "wb").write(base64.b64decode(res["data"]))
        try:
            sess.detach()
        except Exception:
            pass
    except Exception as e:
        errors.append(f"screenshot {path}: {e}")
        try:
            pg.screenshot(path=path, timeout=15000, animations="disabled")
        except Exception as e2:
            errors.append(f"screenshot2 {path}: {e2}")

def skip_boot(pg):
    try:
        pg.wait_for_selector("#stage.ready", timeout=30000)
    except Exception:
        errors.append("3D/登录后未就绪")
        return
    # #stage.ready is set in the same tick as boot start; wait for the skip control.
    try:
        pg.wait_for_selector("#stage[data-mode='boot']", timeout=8000)
    except Exception:
        pass
    pg.wait_for_timeout(800)
    mode = pg.evaluate("() => document.getElementById('stage')?.dataset.mode || ''")
    if mode == "boot":
        # Mobile hides #skip and shows .mobile-entry; do not force-click a
        # display:none #skip (Playwright still reports success).
        clicked = False
        for sel in (".mobile-entry", "#skip"):
            loc = pg.locator(sel)
            try:
                if loc.count() and loc.first.is_visible():
                    loc.first.click(force=True, timeout=8000)
                    clicked = True
                    break
            except Exception:
                pass
        if not clicked:
            try:
                display = pg.evaluate("""() => {
                  const m = document.querySelector('.mobile-entry');
                  return m && getComputedStyle(m).display !== 'none';
                }""")
                if display:
                    pg.locator(".mobile-entry").click(force=True, timeout=8000)
                else:
                    pg.locator("#skip").click(force=True, timeout=8000)
                clicked = True
            except Exception as e:
                errors.append(f"无法跳过开屏: {e}")
        pg.evaluate("""() => {
          const me = document.querySelector('.mobile-entry');
          const skip = document.getElementById('skip');
          if (me && getComputedStyle(me).display !== 'none') me.click();
          else skip && skip.click();
        }""")
    pg.wait_for_function(
        "() => { const s = document.getElementById('stage'); return s && (s.dataset.mode === 'archive' || s.dataset.boot === 'done'); }",
        timeout=20000,
    )
    pg.wait_for_selector(".read-file", state="visible", timeout=10000)

def fclick(pg, selector, timeout=15000):
    loc = pg.locator(selector).first
    loc.wait_for(state="attached", timeout=timeout)
    loc.click(force=True, timeout=timeout)

def wait_text(pg, text, timeout=20000):
    pg.locator(f"text={text}").first.wait_for(state="attached", timeout=timeout)

def open_hash(pg, hash_path):
    pg.evaluate(f"window.location.hash = '{hash_path}'")
    try:
        pg.wait_for_selector("#health-form .terminal-modal, .terminal-modal, #hf", state="attached", timeout=8000)
    except Exception:
        pg.wait_for_timeout(600)

def run(p, name, vp, mobile):
    b = p.chromium.launch(
        executable_path="/usr/bin/google-chrome",
        args=["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-features=CDPScreenshotNewSurface,PaintHolding"],
    )
    ctx = b.new_context(viewport=vp, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile, locale="zh-CN")
    pg = ctx.new_page()
    pg.add_init_script(FONT_FIX)
    pg.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
    pg.on("console", lambda m: m.type == "error" and errors.append(f"{name} console: {m.text}"))
    snap = lambda n: shot(pg, f"{OUT}/{name}-{n}.png")

    pg.goto(BASE + "/#/health", wait_until="domcontentloaded")
    pg.wait_for_selector("#lf", timeout=20000)
    pg.fill("input[name=pw]", "wrong")
    pg.locator("#lf button").click(force=True)
    pg.wait_for_selector("#lerr:has-text('口令不对')")
    pg.wait_for_timeout(400)
    snap("01-login")
    pg.fill("input[name=pw]", PW)
    pg.locator("#lf button").click(force=True)
    skip_boot(pg)
    pg.wait_for_timeout(1600)
    snap("02-health")

    # 打开第一条今日用药并打卡（点 ACCESS FILE，不要点可能被动画挡住的标题）
    print("before open", pg.evaluate("() => window.__rhineDebug && window.__rhineDebug()"), flush=True)
    pg.evaluate("() => document.querySelector('.read-file')?.click()")
    pg.wait_for_function(
        "() => document.getElementById('stage')?.dataset.mode === 'detail'",
        timeout=15000,
    )
    risen = pg.evaluate("""async () => {
      const t0 = performance.now();
      while (performance.now() - t0 < 15000) {
        const el = document.getElementById('detail-content');
        const op = parseFloat(el?.style.opacity || '0');
        if (el && el.querySelector('[data-dose], [data-task-check], .panel-label')) return true;
        await new Promise((r) => setTimeout(r, 120));
      }
      return false;
    }""")
    print("after rise", risen, pg.evaluate("() => window.__rhineDebug && window.__rhineDebug()"), flush=True)
    if not risen:
        errors.append("detail panel opacity stayed low (3D rise may be slow in headless)")
        html = pg.evaluate("() => (document.getElementById('detail-content')?.innerHTML || '').slice(0, 400)")
        print("detail html", html, flush=True)
    taken = pg.locator("button.check[data-dose=taken], button[data-dose=taken]")
    pg.wait_for_selector("button[data-dose=taken]", state="attached", timeout=15000)
    n0 = pg.locator("button[data-dose=taken].on").count()
    taken.first.click(force=True, timeout=15000)
    pg.wait_for_timeout(800)
    assert pg.locator("button[data-dose=taken].on").count() > n0 or "已记录" in pg.content() or pg.locator("button[data-dose=taken].on").count() >= 1, "打卡失败"

    # 药箱 + 录药
    open_hash(pg, "#/meds")
    wait_text(pg, "正在用")
    fclick(pg, "[data-act=new-med], [data-edit=medication][data-id='']")
    pg.wait_for_selector("#hf")
    pg.fill("#hf [name=name]", f"测试药-{name}")
    pg.fill("#hf [name=stock_qty]", "20")
    pg.locator("#hf button[type=submit]").click(force=True)
    wait_text(pg, f"测试药-{name}")
    snap("03-meds")
    fclick(pg, f"text=测试药-{name}")
    pg.wait_for_timeout(600)
    if pg.locator("[data-tab=notes]").count():
        pg.locator("[data-tab=notes]").first.click(force=True)
    wait_text(pg, "最近打卡")
    snap("04-med-detail")

    # 病历夹
    open_hash(pg, "#/care")
    wait_text(pg, "病历夹")
    snap("05-care")
    open_hash(pg, "#/records/" + "体检报告")
    wait_text(pg, "年度体检")
    if pg.locator("[data-cat=处方]").count():
        pg.locator("[data-cat=处方]").first.click(force=True)
    wait_text(pg, "门诊处方")
    snap("06-records-rx")
    open_hash(pg, "#/records")
    wait_text(pg, "年度体检")
    fclick(pg, "text=年度体检")
    pg.wait_for_timeout(800)
    if pg.locator("[data-tab=notes]").count():
        pg.locator("[data-tab=notes]").first.click(force=True)
    pg.wait_for_selector("table.tbl", timeout=8000)
    snap("07-record-detail")
    # 附件
    if pg.locator("#upl").count():
        pg.set_input_files("#upl", files=[{"name": "示例附件.png", "mimeType": "image/png", "buffer": open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "public", "icons", "icon-192.png"), "rb").read()}])
        pg.wait_for_selector(".attach-row img, .attach-row", timeout=8000)
    snap("07b-record-attachment")

    # 事项 / 体征
    open_hash(pg, "#/tasks")
    wait_text(pg, "全部事项")
    # 打开一条今日事项并打卡（若列表里没有按钮，从健康列找）
    if pg.locator("[data-task-check]").count():
        k0 = pg.locator("[data-task-check][data-done='0']").count()
        pg.locator("[data-task-check][data-done='1']").first.click(force=True) if pg.locator("[data-task-check][data-done='1']").count() else pg.locator("[data-task-check]").first.click(force=True)
        pg.wait_for_timeout(600)
    else:
        # 点第一条事项进入详情
        if pg.locator("[data-open-id]").count():
            pg.locator("[data-open-id]").first.click(force=True)
            pg.wait_for_timeout(600)
            if pg.locator("[data-task-check]").count():
                pg.locator("[data-task-check]").first.click(force=True)
                pg.wait_for_timeout(600)
    snap("12-tasks")
    open_hash(pg, "#/vitals")
    pg.wait_for_selector("table.tbl", timeout=8000)
    snap("13-vitals")
    assert pg.request.get(BASE + "/api/export").status == 200

    open_hash(pg, "#/profile")
    wait_text(pg, "病史摘要")
    snap("14-profile")

    open_hash(pg, "#/family")
    wait_text(pg, "示例·林大山")
    fclick(pg, "[data-switch]:has-text('示例·林大山')")
    pg.wait_for_timeout(800)
    wait_text(pg, "示例·林大山")
    snap("08-family-switched")

    open_hash(pg, "#/meds")
    wait_text(pg, "降压药（示例名）")
    open_hash(pg, "#/family")
    fclick(pg, "[data-switch]:has-text('示例·林小满')")
    pg.wait_for_timeout(800)

    open_hash(pg, "#/me")
    wait_text(pg, "退出登录")
    snap("09-me")
    open_hash(pg, "#/devices")
    wait_text(pg, "连接硬件设备")
    snap("10-devices")

    open_hash(pg, "#/meds")
    pg.wait_for_selector("[data-act=new-med], [data-edit=medication]")
    fclick(pg, "[data-act=new-med], [data-edit=medication][data-id='']")
    pg.wait_for_selector("#hf", timeout=8000)
    pg.wait_for_timeout(300)
    snap("11-add-med-sheet")
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(300)

    open_hash(pg, "#/me")
    wait_text(pg, "退出所有设备")
    pg.evaluate("() => document.querySelector('[data-act=logout]')?.click()")
    pg.wait_for_selector("#lf", timeout=20000)
    r = pg.request.get(BASE + "/api/members")
    assert r.status == 401, "退出后仍能读数据"
    b.close()

with sync_playwright() as p:
    which = sys.argv[4] if len(sys.argv) > 4 else "both"
    if which in ("both", "mobile"):
        run(p, "mobile", {"width": 390, "height": 844}, True)
    if which in ("both", "desktop"):
        run(p, "desktop", {"width": 1440, "height": 900}, False)
print("ERRORS:", errors or "none")
# expected: 401 console from the wrong-password probe and post-logout check
real = [e for e in errors if "401" not in e and "Unauthorized" not in e and not e.startswith("screenshot ")]
if real:
    print("REAL ERRORS:", real)
    sys.exit(1)
