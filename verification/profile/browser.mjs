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
  for (const [width,height] of [[1280,900],[390,844]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
  }
  await evaluate(`location.hash='#play'`); await delay(150);
  for (let i = 0; i < 100 && !await evaluate('Boolean(document.querySelector("#move-from option"))'); i++) await delay(100);
  assert.ok(await evaluate('Boolean(document.querySelector("#local-board svg"))'), "SVG board rendered");
  for (const [width,height] of [[1280,900],[390,844]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
    await evaluate(`location.hash='#profile'`); await delay(250);
    assert.match(await evaluate(`document.querySelector('#server-social').textContent`), /Serverprofil konnte nicht geladen werden|angemeldetes Gruppenkonto/);
    assert.match(await evaluate(`document.querySelector('#local-profiles').textContent`), /Diese Profile gelten nur in diesem Browser/);
    await evaluate(`(() => {const f=document.querySelector('#local-profiles form');const inputs=f.querySelectorAll('input');inputs[0].value='Alex';inputs[1].value='alex';f.querySelectorAll('[type=radio]')[2].checked=true;f.requestSubmit();})()`);
    assert.match(await evaluate(`document.querySelector('#local-profiles').textContent`), /♝ Alex/);
    await evaluate(`(() => {const root=document.querySelector('#local-history');root.querySelector('input').value='Alex';root.querySelector('textarea').value='[White "Alex"]\\n[Black "Sam"]\\n[Result "1-0"]\\n\\n1. e4 e5 1-0';root.querySelector('button').click();})()`);
    assert.match(await evaluate(`document.querySelector('#local-history').textContent`), /1 importierte abgeschlossene Partien/);
    const layout=await evaluate(`({scroll:document.documentElement.scrollWidth, viewport:innerWidth})`); assert.ok(layout.scroll<=layout.viewport+1);
    await evaluate(`Array.from(document.querySelectorAll('#local-history button')).find(b=>b.textContent==='In Analyse öffnen').click()`); await delay(250);
    assert.match(await evaluate(`document.querySelector('#analysis-module').textContent`), /Partie aus dem lokalen Verlauf geladen/);
    console.log(`Profilverlauf ${width}×${height}: Import und Analyse geprüft`);
  }
} finally { socket?.close(); browser.kill(); server.close(); await delay(500); await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
