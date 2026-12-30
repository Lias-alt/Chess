import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve, extname, sep } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "../../dist");
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm" };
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
const profile = await mkdtemp(resolve(tmpdir(), "karo-browser-"));
const executable = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = spawn(executable, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", `http://127.0.0.1:${port}/#play`], { windowsHide: true });
let socket;
try {
  let endpoint = "";
  browser.on("error", (error) => { endpoint = `ERROR:${error.message}`; });
  browser.stderr.on("data", (data) => { const match = String(data).match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) endpoint = match[1]; });
  for (let i = 0; i < 100 && !endpoint; i++) await delay(100);
  if (!endpoint || endpoint.startsWith("ERROR:")) throw new Error(endpoint || "Chrome did not start");
  const host = new URL(endpoint).host;
  let pages = [];
  for (let i = 0; i < 50 && !pages.length; i++) {
    pages = (await (await fetch(`http://${host}/json/list`)).json()).filter((page) => page.type === "page");
    if (!pages.length) await delay(100);
  }
  socket = new WebSocket(pages[0].webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let sequence = 0;
  const browserErrors = [];
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data); const entry = pending.get(message.id);
    if (entry) { pending.delete(message.id); message.error ? entry.reject(new Error(message.error.message)) : entry.resolve(message.result); }
    else if (["Runtime.exceptionThrown", "Log.entryAdded"].includes(message.method)) browserErrors.push(message.params);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
  await send("Runtime.enable"); await send("Log.enable");
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  for (let i = 0; i < 100 && !await evaluate('Boolean(document.querySelector("#move-from option"))'); i++) await delay(100);
  assert.ok(await evaluate('Boolean(document.querySelector("#local-board svg"))'), `SVG board rendered (${await evaluate('document.querySelector("#board-load-error")?.textContent + " | " + document.querySelector("#local-board")?.innerHTML.slice(0,200)')} | ${JSON.stringify(browserErrors).slice(-1000)})`);
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 500 });
    await delay(250);
    await evaluate("document.dispatchEvent(new CustomEvent('karo-open-play-subview', {detail:{screen:'hub'}}))");
    await evaluate("document.querySelector('#play-hub-root .karo-mode-opt[data-mode=local]').click()");
    assert.equal(await evaluate("document.activeElement?.dataset.mode"), "local");
    await evaluate("document.querySelector('#play-hub-root .karo-time-trigger').click()");
    assert.ok(await evaluate("Boolean(document.querySelector('dialog[open] .karo-time-option'))"));
    await evaluate("Array.from(document.querySelectorAll('dialog[open] .karo-time-option')).find(b => b.textContent === '3 min').click()");
    assert.equal(await evaluate("document.activeElement?.textContent.trim().includes('3 min')"), true);
    await evaluate(`(() => { const root=document.querySelector('#play-hub-root'); const start=[...root.querySelectorAll('button')].find(b=>/Partie starten/.test(b.textContent)); if(!start) throw new Error('Play hub start button missing'); start.click(); })()`);
    await delay(250);
    assert.ok(await evaluate(`Boolean(document.querySelector('#local-board svg'))`), "local board opens from the Play hub");
    // The hub starts a timed game. Undo is intentionally disabled with a clock.
    await evaluate(`(() => {
      const form = document.querySelector('#local-match-controls form');
      for (const value of ['free', 'local', 'w']) {
        const select = form.querySelector('option[value="' + value + '"]').parentElement;
        select.value = value;
        select.dispatchEvent(new Event('change'));
      }
      form.requestSubmit();
    })()`);
    await delay(150);
    await evaluate(`document.querySelector('#local-board .square[data-square="e2"]').scrollIntoView({block:'center'})`);
    await delay(350);
    const layout = await evaluate(`(() => { const r = document.querySelector('#local-board').getBoundingClientRect(); return {width:r.width,height:r.height,scroll:document.documentElement.scrollWidth, viewport:innerWidth}; })()`);
    assert.ok(layout.width > 200 && Math.abs(layout.width - layout.height) < 3, JSON.stringify(layout));
    assert.ok(layout.scroll <= layout.viewport + 1, JSON.stringify(layout));
    await evaluate(`document.querySelector('#game-new').click()`);
    const center = async (square) => evaluate(`(() => { const r = document.querySelector('#local-board .square[data-square="${square}"]').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
    await evaluate("document.querySelector('#local-board').focus()");
    const press = async key => {
      await send("Input.dispatchKeyEvent", { type: "keyDown", key });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key });
    };
    await press("Enter");
    assert.ok(await evaluate("Boolean(document.querySelector('#local-board .karo-fx-dot'))"));
    await press("Escape");
    assert.equal(await evaluate("Boolean(document.querySelector('#local-board .karo-fx-dot'))"), false);
    await press("Enter");
    await press("ArrowUp");
    await press("ArrowUp");
    await press("Enter");
    assert.match(await evaluate("document.querySelector('#move-history').textContent"), /e4/);
    await evaluate("document.querySelector('#game-undo').click()");
    await delay(400);
    const from = await center("e2"), to = await center("e4");
    const targetInfo = await evaluate(`JSON.stringify({from:[${from.x},${from.y}],to:[${to.x},${to.y}],height:innerHeight,scrollY,board:document.querySelector('#local-board').getBoundingClientRect().toJSON(),targets:[document.elementFromPoint(${from.x},${from.y})?.outerHTML.slice(0,100),document.elementFromPoint(${to.x},${to.y})?.outerHTML.slice(0,100)]})`);
    const click = async ({x,y}) => {
      await send("Input.dispatchMouseEvent", {type:"mousePressed", x,y,button:"left",clickCount:1});
      await send("Input.dispatchMouseEvent", {type:"mouseReleased", x,y,button:"left",clickCount:1});
    };
    await click(from); await click(to); await delay(150);
    assert.match(await evaluate(`document.querySelector('#game-status').textContent`), /Schwarz am Zug/, `move was committed (${await evaluate(`document.querySelector('#move-feedback').textContent + " | " + document.querySelector('#move-history').textContent`)}; ${targetInfo})`);
    assert.match(await evaluate(`document.querySelector('#move-history').textContent`), /e4/);
    assert.ok(await evaluate(`Boolean(document.querySelector('#local-board [data-piece="wp"][transform*="translate"]'))`), "board still contains SVG pieces after e4");
    await evaluate(`document.querySelector('#game-undo').click()`);
    await delay(120);
    await evaluate(`document.querySelector('#game-new').click()`);
    await delay(120);
    assert.doesNotMatch(await evaluate(`document.querySelector('#move-history').textContent`), /e4/);
    if (width < 500) {
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from.x, y: from.y }] });
      await delay(80);
      await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: to.x, y: to.y }] });
      await delay(80);
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x, y: from.y });
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 });
      await delay(80);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: to.x, y: to.y, button: "left", buttons: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", clickCount: 1 });
    }
    await delay(150);
    assert.match(await evaluate(`document.querySelector('#game-status').textContent`), /Schwarz am Zug/);
    await evaluate(`document.querySelector('#pgn-export').click()`);
    assert.match(await evaluate(`document.querySelector('#notation-output').value`), /e4/);
    await evaluate(`document.querySelector('#game-undo').click()`);
    await delay(120);
    assert.equal(await evaluate("document.querySelector('#game-undo').disabled"), true, "undo stack empty after undo");
    await delay(300);
    const beforeFlip = (await center("e2")).y - (await center("e4")).y;
    await evaluate(`document.querySelector('#game-flip').click()`);
    await delay(400);
    const afterFlip = (await center("e2")).y - (await center("e4")).y;
    assert.ok(beforeFlip * afterFlip < 0, "board orientation changed");
    await evaluate(`document.querySelector('#fen-export').click()`);
    assert.match(await evaluate(`document.querySelector('#notation-output').value`), / w KQkq /);
    console.log(`Browser ${width}×${height}: Brett, Klickzug, ${width < 500 ? "Touch" : "Drag"}, Undo, Drehung, PGN und FEN geprüft`);
  }
  await evaluate(`(() => { document.querySelector('#fen-input').value = '7k/P7/8/8/8/8/8/7K w - - 0 1'; document.querySelector('#fen-form').requestSubmit(); document.querySelector('#local-board').scrollIntoView(); })()`);
  await delay(200);
  assert.match(await evaluate(`document.querySelector('#move-from').value`), /a7/);
  await evaluate(`(() => { document.querySelector('#move-to').value = 'a8'; document.querySelector('#move-promotion').value = 'n'; document.querySelector('#keyboard-move').requestSubmit(); document.querySelector('#fen-export').click(); })()`);
  assert.match(await evaluate(`document.querySelector('#notation-output').value`), /^N6k\//);
  await delay(100);
  assert.ok(await evaluate(`Boolean(document.querySelector('#local-board [data-piece="wn"][data-square="a8"]'))`), "board matches promoted knight");
  await evaluate(`(() => { document.querySelector('#fen-input').value = 'invalid'; document.querySelector('#fen-form').requestSubmit(); document.querySelector('#fen-export').click(); })()`);
  assert.match(await evaluate(`document.querySelector('#notation-output').value`), /^N6k\//);
  await evaluate(`(() => { document.querySelector('#fen-input').value = '7k/P7/8/8/8/8/8/7K w - - 0 1'; document.querySelector('#fen-form').requestSubmit(); document.querySelector('#local-board').scrollIntoView(); })()`);
  await delay(150);
  const squareCenter = (square) => evaluate(`(() => { const r = document.querySelector('#local-board .square[data-square="${square}"]').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  for (const square of ["a7", "a8"]) {
    const { x, y } = await squareCenter(square);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  }
  assert.ok(await evaluate(`document.querySelector('#promotion-dialog').open`), "promotion dialog opens");
  await evaluate(`document.querySelector('#promotion-dialog button[value="r"]').click()`);
  for (let i = 0; i < 30 && !await evaluate('Boolean(document.querySelector(\'#local-board [data-piece="wr"][data-square="a8"]\'))'); i++) await delay(50);
  assert.ok(await evaluate(`Boolean(document.querySelector('#local-board [data-piece="wr"][data-square="a8"]'))`), "board matches selected promotion");
  console.log("Browser: FEN-Import, Tastatur-Zugauswahl, Unterverwandlung und ungültige FEN geprüft");
  await evaluate(`location.hash = "#analysis"`);
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 500 });
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) { ready = await evaluate(`Boolean(document.querySelector('#analysis-module .analysis-engine-panel'))`); if (!ready) await delay(50); }
    assert.ok(ready, "analysis panel mounted");
    await evaluate(`Array.from(document.querySelectorAll("#analysis-module .analysis-engine-panel button")).find(b => b.textContent === "Jetzt analysieren").click()`);
    let candidates = false;
    for (let i = 0; i < 100 && !candidates; i++) { candidates = await evaluate(`Boolean(document.querySelector('#analysis-module .engine-candidates li'))`); if (!candidates) await delay(50); }
    assert.ok(candidates, `analysis Worker returned candidates at ${width}px (${await evaluate(`document.querySelector('[data-engine-progress]')?.textContent`)}; ${JSON.stringify(browserErrors).slice(-1000)})`);
    const layout = await evaluate(`({scroll:document.documentElement.scrollWidth, viewport:innerWidth, score:document.querySelector('.engine-score')?.textContent})`);
    assert.ok(layout.scroll <= layout.viewport + 1, JSON.stringify(layout));
    assert.ok(layout.score, "score or mate result shown");
    console.log(`Analysis ${width}×${height}: Worker, Kandidaten, Bewertung und Layout geprüft`);
  }
  await evaluate(`location.hash = "#play"`);
  await delay(150);
  await evaluate(`(() => { const details = document.querySelector('#local-match-controls details'); details.open = true; const selects = [...details.querySelectorAll('select')]; selects[0].value = 'bot'; selects[3].value = 'free'; selects[5].value = 'w'; details.querySelector('form').requestSubmit(); })()`);
  await evaluate(`(() => { const from = document.querySelector('#move-from'); from.value = 'e2'; from.dispatchEvent(new Event('change', {bubbles:true})); document.querySelector('#move-to').value = 'e4'; document.querySelector('#keyboard-move').requestSubmit(); })()`);
  let botReplied = false;
  for (let i = 0; i < 330 && !botReplied; i++) { botReplied = await evaluate(`/e4/.test(document.querySelector('#move-history').textContent) && document.querySelectorAll('#move-history li').length >= 1 && /Weiß am Zug/.test(document.querySelector('#game-status').textContent)`); if (!botReplied) await delay(100); }
  assert.ok(botReplied, `browser Worker bot replied with a committed history move (${await evaluate(`document.querySelector('#game-status').textContent + " | " + document.querySelector('#move-feedback').textContent + " | " + document.querySelector('#move-history').textContent`)}; ${JSON.stringify(browserErrors).slice(-1000)})`);
  assert.match(await evaluate(`document.querySelector('#game-status').textContent`), /Bot · Einfache|Bot · Einfach/);
  console.log("Bot: Such-Worker-Zug in der Partiehistorie geprüft");
} finally {
  socket?.close();
  browser.kill();
  server.close();
  await delay(500);
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
