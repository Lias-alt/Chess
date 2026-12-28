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
  for (let i = 0; i < 100 && !await evaluate('Boolean(document.querySelector("#move-from option"))'); i++) await delay(100);
  assert.ok(await evaluate('Boolean(document.querySelector("#local-board svg"))'), "SVG board rendered");
  for (const [width,height] of [[1280,900],[390,844]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
    await evaluate(`location.hash='#play'`); await delay(250);
    await evaluate(`(() => {const root=document.querySelector('#local-tournaments');const f=root.querySelector('form');const a=f.querySelectorAll('input');['Test', '2', '1', '0.5'].forEach((v,i)=>a[i].value=v);f.requestSubmit();})()`);
    for (const name of ['A','B','C']) await evaluate(`(() => {const root=document.querySelector('#local-tournaments');root.querySelector('input[placeholder="Teilnehmername"]').value='${name}';Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='Hinzufügen').click();})()`);
    await evaluate(`Array.from(document.querySelectorAll('#local-tournaments button')).find(b=>b.textContent==='Paarungen vorschlagen').click()`);
    await evaluate(`Array.from(document.querySelectorAll('#local-tournaments button')).find(b=>b.textContent==='Runde bestätigen').click()`);
    await evaluate(`Array.from(document.querySelectorAll('#local-tournaments button')).find(b=>b.textContent==='Ergebnis speichern').click()`);
    assert.match(await evaluate(`document.querySelector('#local-tournaments').textContent`), /Zwischen den Runden/);
    await evaluate(`(() => {const root=Array.from(document.querySelectorAll('details')).find(d=>d.querySelector('summary')?.textContent==='Lokale Puzzle-Battle-Übung');const f=root.querySelector('form');const a=f.querySelectorAll('input');['A','B','60','1'].forEach((v,i)=>a[i].value=v);f.requestSubmit();root.querySelector('button').click();})()`);
    await evaluate(`(() => {const root=Array.from(document.querySelectorAll('details')).find(d=>d.querySelector('summary')?.textContent==='Lokale Puzzle-Battle-Übung');const f=root.querySelector('form');const s=f.querySelector('select');s.value=Array.from(s.options).find(o=>o.value!=='Qf8#').value;f.requestSubmit();root.querySelector('button').click();})()`);
    await evaluate(`(() => {const root=Array.from(document.querySelectorAll('details')).find(d=>d.querySelector('summary')?.textContent==='Lokale Puzzle-Battle-Übung');const f=root.querySelector('form');const s=f.querySelector('select');s.value=Array.from(s.options).find(o=>o.value!=='Qf8#').value;f.requestSubmit();})()`);
    assert.match(await evaluate(`Array.from(document.querySelectorAll('details')).find(d=>d.querySelector('summary')?.textContent==='Lokale Puzzle-Battle-Übung').textContent`), /Remis/);
    await evaluate(`Array.from(document.querySelectorAll('details')).find(d=>d.querySelector('summary')?.textContent==='Lokale Puzzle-Battle-Übung').querySelector('button').click()`);
    const layout=await evaluate(`({scroll:document.documentElement.scrollWidth, viewport:innerWidth})`); assert.ok(layout.scroll<=layout.viewport+1,JSON.stringify(layout));
    console.log(`Turniere ${width}×${height}: Erstellung, Freilos, Runde und Ergebnis geprüft`);
  }
} finally { socket?.close(); browser.kill(); server.close(); await delay(500); await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
