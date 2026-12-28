import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = resolve(import.meta.dirname, "../../..");
const temporary = await mkdtemp(join(import.meta.dirname, ".run-"));
const port = 18793;
let child;
let output = "";

async function request(path) {
  const response = await fetch(`http://127.0.0.1:${port}/${path}`, { signal: AbortSignal.timeout(1500) });
  if (!response.ok) throw new Error(`Fixture returned ${response.status}: ${await response.text()}`);
  return response.json();
}

async function start() {
  output = "";
  child = spawn(process.execPath, ["node_modules/wrangler/wrangler-dist/cli.js", "dev", "--config", "verification/online/runtime/wrangler.toml", "--local", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", join(temporary, "state")], {
    cwd: root, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, XDG_CONFIG_HOME: join(temporary, "config"), APPDATA: join(temporary, "config"), WRANGLER_SEND_METRICS: "false", CI: "true" }
  });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => { output = (output + chunk).slice(-16000); });
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`Wrangler exited ${child.exitCode}\n${output}`);
    try { await request("read"); return; } catch {}
    await delay(250);
  }
  throw new Error(`Wrangler did not become ready\n${output}`);
}

async function stop() {
  if (!child || child.exitCode !== null) return;
  const ended = new Promise((resolveExit) => child.once("exit", resolveExit));
  child.kill();
  await Promise.race([ended, delay(5000)]);
  child = null;
}

try {
  await start();
  assert.equal((await request("setup")).ok, true);
  assert.equal((await request("initialize")).error, null);
  assert.equal((await request("move")).error, null);
  assert.equal((await request("move")).error, "stale");
  assert.equal((await request("read")).game.sequence, 1);
  const archive = await request("archive");
  assert.equal(archive.room_sequence, 1);
  assert.equal(archive.final_fen, (await request("read")).game.fen);
  assert.equal((await request("resign")).error, null);
  const finished = await request("archive");
  assert.equal(finished.status, "finished");
  assert.equal(finished.result, "white_win");
  await stop();
  await start();
  const restored = await request("read");
  assert.equal(restored.game.sequence, 2);
  assert.equal(restored.game.events[0].san, "e4");
  assert.equal((await request("archive")).room_sequence, 2);
  console.log("Lokales Durable Object und D1: Zug, Sequenz, Archiv und Wiederherstellung bestanden.");
} finally {
  await stop();
  await rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
