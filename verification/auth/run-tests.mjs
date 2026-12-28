import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
const wrangler = "node_modules/wrangler/bin/wrangler.js";
const config = "verification/auth/wrangler.toml";
const state = `verification/auth/state-run-${Date.now()}`;
const localWranglerHome = join(projectRoot, "verification/auth/wrangler-home");
await mkdir(localWranglerHome, { recursive: true });
const testEnv = {
  ...process.env,
  XDG_CONFIG_HOME: localWranglerHome,
  XDG_CACHE_HOME: localWranglerHome,
  APPDATA: localWranglerHome,
  LOCALAPPDATA: localWranglerHome,
};

function run(args, { inherit = true } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: projectRoot, env: testEnv, stdio: inherit ? "inherit" : "ignore", windowsHide: true });
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
}

for (let runIndex = 0; runIndex < 2; runIndex++) {
  const migration = await run([wrangler, "--config", config, "d1", "migrations", "apply", "DB", "--local", "--persist-to", state]);
  if (migration.code !== 0) throw new Error(`Local migration run ${runIndex + 1} failed (${migration.code ?? migration.signal})`);
}

const server = spawn(process.execPath, [wrangler, "--config", config, "dev", "--local", "--persist-to", state, "--ip", "127.0.0.1", "--port", "8788"], {
  cwd: projectRoot,
  env: testEnv,
  stdio: "inherit",
  windowsHide: true,
});

try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error(`Local Worker exited before readiness (${server.exitCode})`);
    try {
      const response = await fetch("http://127.0.0.1:8788/_spike/status", { signal: AbortSignal.timeout(1000) });
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(500);
  }
  if (!ready) throw new Error("Local auth Worker did not become ready on 127.0.0.1:8788");
  const result = await run(["--test", "verification/auth/tests.mjs"]);
  if (result.code !== 0) process.exitCode = result.code ?? 1;
} finally {
  server.kill("SIGINT");
  await Promise.race([
    new Promise((resolve) => server.once("exit", resolve)),
    delay(5000),
  ]);
}
