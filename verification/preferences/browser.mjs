import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve, extname, sep } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "../../dist");
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    const file = resolve(root, `.${path === "/" ? "/index.html" : path}`);
    if (!file.startsWith(root + sep)) throw new Error("Invalid path");
    res.setHeader("content-type", types[extname(file)] ?? "application/octet-stream");
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const port = server.address().port;
const profile = await mkdtemp(resolve(import.meta.dirname, ".browser-"));
const executable = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = spawn(executable, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", `http://127.0.0.1:${port}/#play`], { windowsHide: true });
let socket;
try {
  let endpoint = "", diagnostics = "";
  browser.on("error", (error) => { endpoint = `ERROR:${error.message}`; });
  browser.stderr.on("data", (data) => { diagnostics = (diagnostics + data).slice(-2000); const match = diagnostics.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) endpoint = match[1]; });
  for (let i = 0; i < 100 && !endpoint; i++) await delay(100);
  if (!endpoint || endpoint.startsWith("ERROR:")) throw new Error(endpoint || `Browser did not start: ${diagnostics || "no stderr output"}`);
  const host = new URL(endpoint).host;
  let pages = [];
  for (let i = 0; i < 50 && !pages.length; i++) {
    pages = (await (await fetch(`http://${host}/json/list`)).json()).filter((page) => page.type === "page");
    if (!pages.length) await delay(100);
  }
  socket = new WebSocket(pages[0].webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let sequence = 0;
  const pageErrors = [];
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data); const entry = pending.get(message.id);
    if (entry) { pending.delete(message.id); message.error ? entry.reject(new Error(message.error.message)) : entry.resolve(message.result); }
    if (message.method === "Runtime.exceptionThrown") pageErrors.push(message.params.exceptionDetails.exception?.description);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  await send("Runtime.enable");
  await send("Page.reload");
  for (let i = 0; i < 60 && !await evaluate('Boolean(document.querySelector("#local-board svg"))'); i++) await delay(100);
  assert.ok(await evaluate('Boolean(document.querySelector("#local-board svg"))'), `SVG board rendered. ${pageErrors.join("\n")}`);
  await evaluate('document.querySelector("#welcome-sign-in[open] [data-welcome-skip]")?.click()');
  assert.equal(await evaluate('document.querySelector("#local-board svg.cm-chessboard").dataset.boardTheme'), "jade");
  assert.equal(await evaluate('document.querySelectorAll("#local-board .karo-frame-rosette").length'), 4);
  assert.match(await evaluate('document.querySelector("#local-board use.piece").getAttribute("href")'), /staunty\.svg#/);
  await evaluate(`(async()=>{const {createNotice}=await import('/src/preferences.mjs');createNotice(localStorage,{category:'system',title:'Browser-Prüfung',body:'Temporäre Testmeldung',at:Date.now()});return true})()`);
  for (const [width,height] of [[1280,900],[390,844]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
    assert.ok(await evaluate(`Boolean(document.querySelector('.skip-link[href="#main-content"]'))`), "skip link reaches main content");
    for (const route of ["home", "play", "puzzles", "learn", "analysis", "profile", "settings"]) {
      await evaluate(`location.hash='#${route}'`); await delay(120);
      const state=await evaluate(`(() => {const visible=[...document.querySelectorAll('[data-view]')].filter(v=>!v.hidden);const heading=document.querySelector('[data-view="${route}"] h1');const active=[...document.querySelectorAll('.nav-item[data-route], .mobile-nav-item[data-route]')].filter(a=>a.getAttribute('aria-current')==='page');const unnamed=[...document.querySelectorAll('[data-view="${route}"] button,[data-view="${route}"] a,[data-view="${route}"] input,[data-view="${route}"] select,[data-view="${route}"] textarea')].filter(e=>e.getClientRects().length&&!(e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||e.labels?.length||e.innerText?.trim()||e.textContent?.trim()||e.title));return {visible:visible.length,heading:!!heading,headingVisible:!!heading?.getClientRects().length,focus:document.activeElement===heading,active:active.length,unnamed:unnamed.length};})()`);
      assert.equal(state.visible,1,`${route} has one visible view`);assert.ok(state.heading,`${route} has a heading`);if (state.headingVisible) assert.ok(state.focus,`${route} heading receives focus`);assert.ok(state.active >= 1,`${route} marks a navigation link current`);assert.equal(state.unnamed,0,`${route} visible controls have accessible names`);
    }
    await evaluate(`location.hash='#settings'`); await delay(250);
    assert.ok(await evaluate(`Boolean(document.querySelector('#settings-module h2'))`));
    await evaluate(`(() => {
      const jade = document.querySelector('#settings-module select[aria-label="Brettdesign"]');
      jade.value = "jade";
      jade.dispatchEvent(new Event("change"));
    })()`);
    const jadeLayout = await evaluate(`(() => {
      const shell = document.querySelector(".board-appearance-preview .karo-board-shell");
      const art = shell.querySelector(".karo-jade-ornaments");
      return { padding: parseFloat(getComputedStyle(shell).paddingLeft), visible: getComputedStyle(art).display === "block" };
    })()`);
    assert.ok(jadeLayout.visible && jadeLayout.padding >= 8, "Jade has a visible frame beyond the playing grid");
    const theme = width === 1280 ? "slate" : "classic";
    await evaluate(`for (const [label, value] of [["Brettdesign", "${theme}"], ["Figurensatz", "standard"]]) {
      const control = document.querySelector('#settings-module select[aria-label="' + label + '"]');
      control.value = value;
      control.dispatchEvent(new Event("change"));
    }`);
    assert.equal(await evaluate('document.querySelector(".board-appearance-preview svg.cm-chessboard").dataset.boardTheme'), theme);
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".board-appearance-preview .karo-jade-ornaments")).display'), "none");
    assert.match(await evaluate('document.querySelector(".board-appearance-preview use.piece").getAttribute("href")'), /standard\.svg#/);
    for (let i = 0; i < 30 && !await evaluate('document.querySelector(".board-appearance-preview use.piece").getBBox().width > 0'); i++) await delay(50);
    assert.ok(await evaluate('document.querySelector(".board-appearance-preview use.piece").getBBox().width > 0'), "piece sprite visibly renders");
    assert.equal(await evaluate('document.querySelector("#local-board svg.cm-chessboard").dataset.boardTheme'), theme);
    assert.match(await evaluate('document.querySelector("#local-board use.piece").getAttribute("href")'), /standard\.svg#/);
    const labels=await evaluate(`Array.from(document.querySelectorAll('#settings-module label')).every(l=>l.textContent.trim().length>0)`);assert.equal(labels,true);
    await evaluate(`(() => {const s=Array.from(document.querySelectorAll('#settings-module select')).find(x=>x.getAttribute('aria-label')==='Schriftgröße');s.value='150';s.dispatchEvent(new Event('change'));})()`);
    assert.equal(await evaluate(`document.documentElement.style.getPropertyValue('--user-font-scale')`),'150%');
    await evaluate(`(() => {const c=Array.from(document.querySelectorAll('#settings-module input[type=checkbox]')).find(x=>x.parentElement.textContent.includes('Bewegung reduzieren'));c.checked=true;c.dispatchEvent(new Event('change'));})()`);
    assert.equal(await evaluate(`document.documentElement.dataset.reducedMotion`),'true');
    if (width === 1280) {
      await evaluate(`document.querySelector('#notifications-module button[aria-label^="Benachrichtigung „Browser-Prüfung“ als gelesen markieren"]').click()`);
      assert.equal(await evaluate(`JSON.parse(localStorage.getItem('karo.notices.v1'))[0].read`),true);
      assert.equal(await evaluate(`document.querySelector('#notifications-module [role=status]').textContent`),'Benachrichtigung als gelesen markiert.');
      assert.equal(await evaluate(`document.activeElement.textContent`),'Browser-Prüfung');
      await evaluate(`document.querySelector('#notifications-module button[aria-label^="Benachrichtigung „Browser-Prüfung“ löschen"]').click()`);
      assert.equal(await evaluate(`JSON.parse(localStorage.getItem('karo.notices.v1')).length`),0);
    }
    const layout=await evaluate(`({scroll:document.documentElement.scrollWidth,viewport:innerWidth})`);assert.ok(layout.scroll<=layout.viewport+1,JSON.stringify(layout));
    assert.ok(await evaluate(`document.querySelector('#settings-module button').getClientRects().length>0`));
    console.log(`Einstellungen ${width}×${height}: Labels, Schriftgröße, reduzierte Bewegung und Reflow geprüft`);
  }
  await send("Page.reload");
  for (let i = 0; i < 100 && !await evaluate('Boolean(document.querySelector(".board-appearance-preview use.piece"))'); i++) await delay(100);
  assert.equal(await evaluate('document.querySelector(".board-appearance-preview svg.cm-chessboard").dataset.boardTheme'), "classic");
  assert.match(await evaluate('document.querySelector(".board-appearance-preview use.piece").getAttribute("href")'), /standard\.svg#/);
} finally { socket?.close();browser.kill();server.close();await delay(500);await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
