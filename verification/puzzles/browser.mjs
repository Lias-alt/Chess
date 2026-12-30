import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve, extname, sep } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { Chess } from "chess.js";

const root = resolve(import.meta.dirname, "../../dist");
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/api/v1/me") {
      res.writeHead(401, { "content-type": "application/json" }).end('{"error":"unauthorized"}');
      return;
    }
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
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data); const entry = pending.get(message.id);
    if (entry) { pending.delete(message.id); message.error ? entry.reject(new Error(message.error.message)) : entry.resolve(message.result); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  for (let i = 0; i < 100 && !await evaluate('Boolean(document.querySelector("#local-board svg"))'); i++) await delay(100);
  assert.ok(await evaluate('Boolean(document.querySelector("#local-board svg"))'), "SVG board rendered");
  assert.ok(await evaluate('document.querySelector("#welcome-sign-in").open'), "first visit opens sign-in");
  await evaluate('document.querySelector("[data-welcome-skip]").click()');
  await send("Page.reload");
  await delay(350);
  assert.ok(await evaluate('!document.querySelector("#welcome-sign-in").open && document.querySelector("#auth-panel #login-form")'), "returning visit keeps sign-in in profile");
  const click = label => evaluate(`Array.from(document.querySelectorAll('#puzzle-module button')).find(b => b.textContent === ${JSON.stringify(label)}).click()`);
  const answer = san => evaluate(`(() => {const f=document.querySelector('#puzzle-module .learning-move-form'); f.querySelector('select').value=${JSON.stringify(san)}; f.requestSubmit();})()`);
  const puzzleText = () => evaluate("document.querySelector('#puzzle-module').textContent");
  // Count starts on native Web Audio nodes without changing autoplay policy.
  await evaluate(`window.audioStarts = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function(...args) { window.audioStarts++; return start.apply(this,args); }; true`);
  for (const [width, height] of [[1280,900],[390,844]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
    await evaluate("location.hash='#puzzles'"); await delay(250);
    assert.match(await puzzleText(), /Tagesrätsel/);
    await evaluate("document.querySelector('.karo-path-stage-nav button:last-child').click()");
    assert.match(await puzzleText(), /Etappe 2\//);
    await evaluate("document.querySelector('.karo-path-stage-nav button:first-child').click()");
    assert.match(await puzzleText(), /Etappe 1\//);
    await send('Input.dispatchKeyEvent', {type:'keyDown', key:'Tab', code:'Tab',windowsVirtualKeyCode:9});
    await send('Input.dispatchKeyEvent', {type:'keyUp', key:'Tab', code:'Tab',windowsVirtualKeyCode:9});
    await evaluate("document.querySelector('#puzzle-module .karo-path-daily-btn').click()"); await delay(150);
    const layout=await evaluate(`({scroll:document.documentElement.scrollWidth, viewport:innerWidth, width:document.querySelector('#puzzle-module .learning-board').getBoundingClientRect().width})`);
    assert.ok(layout.width>200 && layout.scroll<=layout.viewport+1,JSON.stringify(layout));
    await click("Hinweis aufdecken");
    await click("Lösung anzeigen");
    assert.match(await puzzleText(), /Lösung aufgedeckt/);
    await click("Alle Rätsel");
    for (const filter of ["solved","all"]) {
      await evaluate(`(() => {const s=document.querySelector('.puzzle-filter');s.value='${filter}';s.dispatchEvent(new Event('change'));})()`);
    }
    await evaluate("document.querySelector('[data-puzzle-id=mate1] button').click()");
    await answer("Qg8+");
    assert.match(await puzzleText(), /Versuche es erneut/);
    const before = await evaluate("audioStarts");
    await answer("Qe8#");
    assert.match(await puzzleText(), /Rätsel gelöst!Qe8#/);
    assert.ok(await evaluate('Boolean(document.querySelector(".karo-puzzle-mate .karo-svg-check.is-mate"))'), "mate is shown on the final board");
    await click("Nächstes Rätsel →");
    assert.ok(await evaluate('Boolean(document.querySelector(".karo-puzzle-arrive"))'), "next puzzle enters with a transition");
    assert.ok(await evaluate("audioStarts") > before, "solution makes sound");
    await click("Alle Rätsel");
    await evaluate("document.querySelector('[data-puzzle-id=mate2] button').click()");
    await answer("Kg6+");
    await click("Hinweis aufdecken");
    assert.match(await puzzleText(), /Eine Fortsetzung ist Qb8#/);
    await answer("Qe8#");
    assert.match(await puzzleText(), /Kg6\+  Kg8  Qe8#/);
    await click("← Zum Pfad");
    await evaluate("location.hash='#settings'"); await delay(200);
    assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "settings reflow");
    await evaluate(`for (const el of document.querySelectorAll('[data-volume]')) {
      el.value = el.dataset.volume === 'gameVolume' ? '51' : '23';
      el.dispatchEvent(new Event('input'));
    }`);
    const prefs = await evaluate("JSON.parse(localStorage.getItem('karo.preferences.v1'))");
    assert.equal(prefs.gameVolume,51);
    assert.equal(prefs.uiVolume,23);
    const previewStart = await evaluate("audioStarts");
    await evaluate("Array.from(document.querySelectorAll('#settings-module button')).find(b => b.textContent === 'Schlag anhören').click()");
    assert.ok(await evaluate("audioStarts") > previewStart, "sound preview");
    const toggle = () => evaluate("Array.from(document.querySelectorAll('#settings-module label')).find(l => l.textContent.includes('Alle Töne')).querySelector('input').click()");
    await toggle();
    const muted = await evaluate("audioStarts");
    await evaluate("location.hash='#puzzles'"); await delay(180);
    await evaluate("document.querySelector('#puzzle-module .karo-path-daily-btn').click()");
    await click("Hinweis aufdecken");
    assert.equal(await evaluate("audioStarts"), muted);
    await click("← Zum Pfad");
    await evaluate("location.hash='#settings'"); await delay(100);
    await toggle();
    await evaluate("location.hash='#learn'"); await delay(200);
    await evaluate("document.querySelector('#learning-module .karo-path-list-btn').click()");
    await evaluate("Array.from(document.querySelectorAll('#learning-module article')).find(c=>c.textContent.includes('Taktik:')).querySelector('button').click()");
    await evaluate("document.querySelector('#learning-module .learning-course-grid button').click()");
    await evaluate("Array.from(document.querySelectorAll('#learning-module button')).find(b => b.textContent === 'Weiter').click()");
    const lessonStart = await evaluate("audioStarts");
    for (const move of ["Nc7+", "Qh7#"]) {
      await evaluate(`(() => {const f=document.querySelector('#learning-module .learning-move-form'); f.querySelector('select').value=${JSON.stringify(move)}; f.requestSubmit();})()`);
    }
    assert.match(await evaluate("document.querySelector('#learning-module').textContent"),/Lektion abgeschlossen/);
    assert.ok(await evaluate("audioStarts") > lessonStart, "training feedback");
    await evaluate("document.querySelector('#learning-module .karo-ex-nav button').click()");
    console.log("Rätsel, Varianten, Sound, Lernen und Einstellungen geprüft", width, height);
  }
  await evaluate(`(async () => {
    const { LocalMatchGame } = await import('/src/local-matches.mjs');
    const game = new LocalMatchGame(localStorage);
    game.start({ fen: '7k/7p/8/8/8/8/P7/1N2K3 b - - 0 1', mode: 'bot', bot: { color: 'b', level: 'easy' } });
    location.hash = 'play';
  })()`);
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "Math.random = () => 0.1" });
  await send("Page.reload");
  for (let i = 0; i < 100 && !await evaluate('Boolean(document.querySelector("#local-board svg"))'); i++) await delay(40);
  await evaluate(`(() => {
    const board = document.querySelector('#local-board');
    for (const square of ['b1', 'c3', 'c3', 'd5']) {
      board.dataset.keyboardSquare = square;
      board.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    }
  })()`);
  const readPremoveGame = () => evaluate(`(() => {
    const data = JSON.parse(localStorage.getItem('karo.local-matches.v1'));
    return data.matches.find(match => match.id === data.active).game;
  })()`);
  let premoveGame;
  for (let i = 0; i < 100; i++) {
    premoveGame = await readPremoveGame();
    if (new Chess(premoveGame.fen).get("d5")?.type === "n") break;
    await delay(70);
  }
  assert.deepEqual(new Chess(premoveGame.fen).get("d5"), { type: "n", color: "w" },
    "the second queued knight move executed on the following turn");
  console.log("Zwei aufeinanderfolgende Premoves gegen den Bot geprüft");
} finally { socket?.close(); browser.kill(); server.close(); await delay(500); await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
