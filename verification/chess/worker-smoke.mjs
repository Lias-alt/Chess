import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "../..");
const child = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--local", "--ip", "127.0.0.1", "--port", "8792"], {
  cwd: root, windowsHide: true, stdio: "ignore",
  env: { ...process.env, XDG_CONFIG_HOME: resolve(root, ".wrangler/config"), WRANGLER_SEND_METRICS: "false" },
});
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Local Worker exited (${child.exitCode})`);
    try { if ((await fetch("http://127.0.0.1:8792/api/v1/health")).ok) { ready = true; break; } } catch {}
    await delay(200);
  }
  assert.ok(ready, "local Worker started");
  for (const path of ["/", "/src/chess-ui.mjs", "/src/chess-rules.mjs", "/vendor/chess.js/chess.js", "/vendor/cm-chessboard/src/Chessboard.js", "/vendor/cm-chessboard/assets/pieces/standard.svg"]) {
    const response = await fetch(`http://127.0.0.1:8792${path}`);
    assert.equal(response.status, 200, path);
    if (/\.(mjs|js)$/.test(path)) assert.match(response.headers.get("content-type") ?? "", /javascript/);
  }
  console.log("Lokaler Worker liefert API und alle Schachdateien aus.");
} finally { child.kill(); }
