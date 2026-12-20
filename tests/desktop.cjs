// Render the packaged desktop document and styles. Replace only native IPC.
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1428, height: 969 }, locale: "tr-TR" });
  const media = await page.context().newCDPSession(page);
  const emulate = contrast => media.send("Emulation.setEmulatedMedia", {features: [
    {name:"prefers-reduced-transparency",value:"reduce"},
    {name:"prefers-contrast",value:contrast},
    {name:"prefers-reduced-motion",value:"reduce"}
  ]});
  await emulate("no-preference");
  page.on("pageerror", error => console.error(error.message));
  await page.route("**/*", route => route.request().url().startsWith("http://127.0.0.1:4173/")
    ? route.continue() : route.abort());
  await page.addInitScript(() => {
    window.calls = [];
    window.__AURORA_PRELOAD__ = { userSettings: {theme:"dark",lastView:"calendar"}, items:[] };
    window.__TAURI__ = { core: { invoke: async (cmd, args) => {
      window.calls.push({cmd, args});
      if (cmd === "desktop_quit_app") return true;
      if (cmd === "desktop_get_status") return {version:"3.2.3", autoUpdateCheck:true};
      if (cmd === "desktop_check_updates") return {ok:true, hasUpdate:true, latestVersion:"3.2.4",
        assetName:"Aurora.exe",downloadUrl:"https://github.com/kurucaberk/aurora/releases/download/v3.2.4/Aurora.exe"};
      if (cmd === "desktop_prepare_update") return {ok:true, pending:true};
      if (cmd === "desktop_set_pref") return {ok:true, value:args.value};
      return null;
    }}};
  });
  await page.goto("http://127.0.0.1:4173/index.html#calendar");
  await page.waitForSelector("#calendarGrid .cal-day-cell", {timeout:10000});
  await page.waitForSelector("#auroraTitlebar", {timeout:5000});
  await page.evaluate(() => document.fonts.ready);
  const surfaces = () => page.evaluate(() => {
    const style = selector => getComputedStyle(document.querySelector(selector));
    return ["#auroraTitlebar", ".calendar-board", "#dayDetailPanel"].map(selector => {
      const css = style(selector);
      return [css.backgroundColor, css.backdropFilter];
    });
  });
  const checkGlass = async () => {
    const scene = await page.locator("#seasonalAuroraTopGlow").evaluate(el => {
      const {backgroundImage, backgroundSize, backgroundPosition} = getComputedStyle(el);
      return {image:backgroundImage, size:backgroundSize, position:backgroundPosition,
        dark:document.documentElement.dataset.theme === "dark"};
    });
    assert.match(scene.image, /^linear-gradient\(rgba\(0, 0, 0, 0\.06\)/);
    assert.ok(scene.image.includes(scene.dark ? "aurora-night.webp" : "polar-morning.webp"));
    assert.equal(scene.size.split(", ").at(-1), "cover");
    assert.equal(scene.position.split(", ").at(-1), "50% 54%");
    const values = await surfaces();
    console.log("Surfaces", values);
    for (const [color, filter] of values) {
      assert.match(color, /^rgba\(.*0\.[1-7]\d*\)$/);
      assert.match(filter, /blur/);
    }
  };
  await checkGlass();
  assert.equal(await page.locator(".sidebar").evaluate(el => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
  await page.waitForSelector("#auroraUpdateModalBackdrop", {timeout:8500});
  assert.equal(await page.locator("#updModalInstallBtn").count(), 1);
  assert.equal(await page.locator("#updModalLaterBtn").count(), 1);
  assert.match(await page.locator(".upd-modal-desc").textContent(), /20 saniye/);
  assert.equal(await page.evaluate(() => window.calls.some(c => c.cmd === "desktop_prepare_update")), false);
  await page.click("#updModalLaterBtn");
  assert.equal(await page.locator("#auroraUpdateModalBackdrop").count(), 0);
  assert.equal(await page.evaluate(() => window.calls.some(c => c.cmd === "desktop_quit_app")), false);
  await page.click("#tbUpdate");
  await page.waitForSelector("#updModalInstallBtn", {timeout:3000});
  await page.click("#updModalInstallBtn");
  await page.waitForFunction(() => window.calls.some(c => c.cmd === "desktop_prepare_update"), null, {timeout:5000});
  const calls = await page.evaluate(() => window.calls.filter(c => /prepare_update|download_update/.test(c.cmd)));
  assert.equal(calls[0].args.relaunch, true);
  await page.waitForFunction(() => window.calls.some(c => c.cmd === "desktop_quit_app"), null, {timeout:8000});
  for (const width of [1310,1360,1428,1531,1920]) {
    await page.setViewportSize({width, height:width === 1360 ? 870 : 969});
    const blocked = await page.evaluate(() => {
      const items = document.querySelectorAll(".sidebar .nav-item,#northAdd,#cmdPaletteBtn,#tbUpdate,#tbBackBtn,#tbForwardBtn,.tb-win-btn");
      return [...items].filter(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || el.disabled) return false;
        return !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }).map(el => el.id || el.dataset.view || el.className);
    });
    console.log("Width",width,"covered buttons",blocked);
    assert.deepEqual(blocked, []);
    assert.ok(await page.locator("#northAdd").evaluate(el => el.offsetWidth > 90));
    if (width === 1428) await page.screenshot({path:"desktop-night.png"});
  }
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
  await page.waitForTimeout(350);
  await checkGlass();
  await page.screenshot({path:"desktop-morning.png"});
  await page.evaluate(() => document.getElementById("desktopPrefGlass").click());
  await page.waitForTimeout(350);
  assert.ok((await surfaces()).every(([,filter]) => filter === "none"));
  await page.evaluate(() => document.getElementById("desktopPrefGlass").click());
  await emulate("more");
  await page.waitForTimeout(350);
  assert.ok((await surfaces()).every(([,filter]) => filter === "none"));
}

(async () => {
  const browser = await chromium.launch({channel:"chrome"});
  try { await run(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
