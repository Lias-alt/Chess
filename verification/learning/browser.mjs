import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve, extname, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "../../dist");
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try { const pathname = new URL(req.url, "http://localhost").pathname, file = resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`); if (!file.startsWith(root + sep)) throw new Error("Invalid path"); res.setHeader("content-type", types[extname(file)] ?? "application/octet-stream"); res.end(await readFile(file)); }
  catch { res.writeHead(404).end(); }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const profile = await mkdtemp(resolve(import.meta.dirname, ".browser-")), port = server.address().port;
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
  for (let i = 0; i < 50 && !pages.length; i++) { pages = (await (await fetch(`http://${host}/json/list`)).json()).filter((page) => page.type === "page"); if (!pages.length) await delay(100); }
  socket = new WebSocket(pages[0].webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let sequence = 0; const pending = new Map();
  socket.onmessage = ({ data }) => { const message = JSON.parse(data), item = pending.get(message.id); if (item) { pending.delete(message.id); message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result); } };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => { const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
  await send("Runtime.enable");
  for (let i = 0; i < 100 && !await evaluate(`Boolean(document.querySelector('#local-board'))`); i++) await delay(50);
  await evaluate(`localStorage.removeItem('karo.learning.v1'); location.hash = '#learn'`); await delay(300);
  assert.equal(await evaluate(`document.querySelectorAll('#learning-module .karo-learn-world').length`), 5, "five course cards on the learning path");
  await evaluate(`document.querySelector('#learning-module .karo-path-list-btn').click()`);
  assert.equal(await evaluate(`document.querySelectorAll('#learning-module .learning-course-grid .learning-card').length`), 5, "five courses shown");
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 500 }); await delay(100);
    if (width === 1280) {
      await evaluate(`document.querySelector('#learning-module .learning-course-grid .learning-card button').click()`);
      await evaluate(`document.querySelector('#learning-module .learning-course-grid .learning-card button').click()`);
      await evaluate(`Array.from(document.querySelectorAll('#learning-module button')).find(b => b.textContent === 'Weiter').click()`);
      await delay(100);
      const boardReady = await evaluate(`Boolean(document.querySelector('#learning-module .learning-board svg'))`); assert.ok(boardReady, "interactive lesson board shown");
      await evaluate(`document.querySelector('.square[data-square="e2"]').scrollIntoView({block:'center'})`); await delay(350);
      const center = async (square) => evaluate(`(() => { const r=document.querySelector('.square[data-square="${square}"]').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
      const from = await center("e2"), to = await center("e4");
      for (const point of [from, to]) { await send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 }); await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 }); }
      await delay(100);
      assert.match(await evaluate(`document.querySelector('#learning-module').textContent`), /Schach, Matt und Patt/, "board move accepted and lesson advances");
      await evaluate(`Array.from(document.querySelectorAll('#learning-module button')).find(b => b.textContent === 'Weiter').click()`);
      assert.match(await evaluate(`document.querySelector('#learning-module').textContent`), /Lektion abgeschlossen/);
      await evaluate(`document.querySelector('#learning-module button').click()`);
      assert.equal(await evaluate(`document.querySelector('#learning-module .karo-learn-world progress').value`), 1);
    } else {
      await evaluate(`document.querySelector('#learning-module .karo-path-list-btn').click()`);
      const category = await evaluate(`(() => { const s=document.querySelectorAll('#learning-module .learning-filters select')[0]; s.value='Taktik'; s.dispatchEvent(new Event('change',{bubbles:true})); return document.querySelectorAll('#learning-module .learning-course-grid .learning-card').length; })()`);
      assert.equal(category, 1, "category filter narrows the library");
      await evaluate(`document.querySelector('#learning-module .learning-course-grid .learning-card button').click()`);
      await evaluate(`document.querySelector('#learning-module .learning-course-grid .learning-card button').click()`);
      await evaluate(`Array.from(document.querySelectorAll('#learning-module button')).find(b => b.textContent === 'Weiter').click()`);
      const layout = await evaluate(`({scroll:document.documentElement.scrollWidth, viewport:innerWidth, width:document.querySelector('.learning-board').getBoundingClientRect().width})`);
      assert.ok(layout.width > 200 && layout.scroll <= layout.viewport + 1, JSON.stringify(layout));
      const select = await evaluate(`document.querySelector('.learning-move-form select').outerHTML`);
      assert.ok(select.includes("Nc7+"), "tactical candidate is available");
      await evaluate(`Array.from(document.querySelectorAll('#learning-module button')).find(b => b.textContent === 'Hinweis').click()`);
      assert.match(await evaluate(`document.querySelector('.learning-feedback').textContent`), /Hinweis 1\/2/);
      await evaluate(`Array.from(document.querySelectorAll('#learning-module button')).find(b => b.textContent === 'Hinweis').click()`);
      assert.match(await evaluate(`document.querySelector('.learning-feedback').textContent`), /Hinweis 2\/2/);
      await evaluate(`Array.from(document.querySelectorAll('#learning-module button')).find(b => b.textContent === 'Lösung anzeigen').click()`);
      assert.match(await evaluate(`document.querySelector('#learning-module').textContent`), /Lösung: Nc7\+/);
      await evaluate(`Array.from(document.querySelectorAll('#learning-module button')).find(b => b.textContent === 'Stellung zurücksetzen').click()`);
      await evaluate(`(() => { const s=document.querySelector('.learning-move-form select'); s.value=[...s.options].find(o=>o.value!=='Nc7+').value; s.form.requestSubmit(); })()`);
      assert.match(await evaluate(`document.querySelector('.learning-feedback').textContent`), /Noch nicht richtig/);
      await evaluate(`document.querySelector('#learning-module button').click()`);
      await evaluate(`document.querySelector('#learning-module .karo-path-list-btn').click()`);
      await evaluate(`Array.from(document.querySelectorAll('#learning-module button')).find(b => b.textContent.startsWith('Falsche Aufgaben wiederholen')).click()`);
      assert.match(await evaluate(`document.querySelector('#learning-module').textContent`), /Falsche Aufgaben wiederholen/);
      await evaluate(`document.querySelector('#learning-module .learning-card button').click()`);
      await evaluate(`(() => { const s=document.querySelector('.learning-move-form select'); s.value='Nc7+'; s.form.requestSubmit(); })()`);
      assert.match(await evaluate(`document.querySelector('#learning-module').textContent`), /0 Aufgaben warten/);
      await evaluate(`document.querySelector('#learning-module button').click()`);
      await evaluate(`document.querySelector('#learning-module .karo-path-list-btn').click()`);
      assert.match(await evaluate(`document.querySelector('#learning-module').textContent`), /1 Wiederholung abgeschlossen/);
    }
    await evaluate(`document.querySelector('#opening-entry-button').click()`); await delay(100);
    await evaluate(`Array.from(document.querySelectorAll('#opening-module .opening-tabs button')).find(b => b.textContent === 'Bibliothek').click()`);
    assert.equal(await evaluate(`document.querySelectorAll('#opening-module .route-card').length`), 8, "eight curated openings shown");
    const searchCheck = await evaluate(`(() => {
      const input=document.querySelector('#opening-module input[type="search"]');
      input.focus();
      input.value='C50';
      input.dispatchEvent(new Event('input'));
      const result={count:document.querySelectorAll('.opening-library-card').length, focused:document.activeElement===input};
      input.value='';
      input.dispatchEvent(new Event('input'));
      return result;
    })()`);
    assert.deepEqual(searchCheck, {count:1, focused:true});
    const openingLayout = await evaluate(`({scroll:document.documentElement.scrollWidth, viewport:innerWidth, board:document.querySelector('#opening-module .chessboard')?.getBoundingClientRect().width||0})`);
    assert.ok(openingLayout.scroll <= openingLayout.viewport + 1, JSON.stringify(openingLayout));
    await evaluate(`document.querySelector('#opening-module button[aria-label="Explorer: Giuoco Piano"]').click()`); await delay(100);
    assert.ok(await evaluate(`Boolean(document.querySelector('#opening-module .opening-board-panel .chessboard svg'))`), "opening explorer board shown");
    await evaluate(`Array.from(document.querySelectorAll('#opening-module .opening-tabs button')).find(b => b.textContent === 'Repertoire').click()`);
    await evaluate(`(() => {const i=document.querySelector('#opening-module input');i.value='Testsammlung';Array.from(document.querySelectorAll('#opening-module button')).find(b=>b.textContent==='Sammlung erstellen').click();})()`);
    assert.match(await evaluate(`document.querySelector('#opening-module').textContent`), /Testsammlung/);
    await evaluate(`Array.from(document.querySelectorAll('#opening-module .opening-tabs button')).find(b => b.textContent === 'Repertoire').click()`);
    await evaluate(`Array.from(document.querySelectorAll('#opening-module button')).find(b => b.textContent === 'Aktuelle Stellung als Variante speichern').click()`);
    await evaluate(`Array.from(document.querySelectorAll('#opening-module .opening-tabs button')).find(b => b.textContent === 'Training').click()`);
    await evaluate(`(() => {const b=Array.from(document.querySelectorAll('#opening-module button')).find(x=>x.textContent.includes('Testsammlung starten'));if(b)b.click();})()`);
    await evaluate(`(() => {const s=document.querySelector('#opening-module select[aria-label="Trainingszug auswählen"]');if(s&&[...s.options].some(o=>o.value==='e4')){s.value='e4';s.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('#opening-module select[aria-label="Trainingszug auswählen"] option')).some(o => o.textContent === 'Nf3')`), "training skips the opponent reply and asks for the repertoire move");
    await evaluate(`document.querySelector('#opening-module [data-back-to-courses]').click()`);
    console.log(`Eröffnungen ${width}×${height}: Bibliothek, Explorer und Repertoire geprüft`);
    console.log(`Lernen ${width}×${height}: Kursfilter, Lektion, Brett und Fortschritt geprüft`);
  }
} finally {
  socket?.close(); browser.kill(); server.close(); await delay(500); await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
