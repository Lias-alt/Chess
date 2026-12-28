import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, mkdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const migrationDir = new URL("../../migrations/", import.meta.url);
const files = (await readdir(migrationDir)).filter((file) => /^\d{4}_.+\.sql$/.test(file)).sort();
const scripts = await Promise.all(files.map((file) => readFile(new URL(file, migrationDir), "utf8")));

function migratedDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  for (const sql of scripts) db.exec(sql);
  return db;
}

function addUser(db, id) {
  db.prepare("INSERT INTO app_users (id,handle,normalized_handle,created_at,updated_at) VALUES (?,?,?,?,?)")
    .run(id, id, id.toLowerCase(), 100, 100);
  db.prepare("INSERT INTO profiles (user_id,display_name,created_at,updated_at) VALUES (?,?,?,?)")
    .run(id, id, 100, 100);
}

test("all versioned migrations apply from an empty database and reproduce the same schema", () => {
  assert.equal(files.at(-1), "0010_profile_preferred_modes.sql");
  const first = migratedDb();
  const second = migratedDb();
  const schema = (db) => db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
  assert.deepEqual(schema(first), schema(second));
  assert.ok(first.prepare("PRAGMA table_info(games)").all().some((column) => column.name === "room_sequence"));
  assert.equal(first.prepare("PRAGMA foreign_key_check").all().length, 0);
  assert.equal(first.prepare("SELECT count(*) AS n FROM admin_bootstrap_state WHERE singleton=1 AND consumed_at IS NULL").get().n, 1);
  first.close();
  second.close();
});

test("constraints reject duplicate handles, self-friendships, bad game states, and invalid ranges", () => {
  const db = migratedDb();
  addUser(db, "u1");
  addUser(db, "u2");
  assert.equal(db.prepare("SELECT role FROM app_users WHERE id='u1'").get().role, "member");
  assert.throws(() => db.prepare("INSERT INTO app_users (id,handle,normalized_handle,created_at,updated_at) VALUES ('u3','Other','u1',100,100)").run());
  assert.throws(() => db.prepare("INSERT INTO friendships VALUES (?,?,?)").run("u1", "u1", 1));
  assert.throws(() => db.prepare("INSERT INTO time_control_configs VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("bad", 1, "Bad", "blitz", 1, 0, 0, 1, 1, 1));
  db.prepare("INSERT INTO friendship_requests VALUES ('fr1','u1','u2','pending',1,1)").run();
  assert.throws(() => db.prepare("INSERT INTO friendship_requests VALUES ('fr2','u1','u2','pending',2,2)").run());
  db.prepare("UPDATE friendship_requests SET status='declined' WHERE id='fr1'").run();
  db.prepare("INSERT INTO friendship_requests VALUES ('fr2','u1','u2','pending',3,3)").run();
  assert.throws(() => db.prepare("INSERT INTO friendship_requests VALUES ('fr3','u2','u1','pending',4,4)").run(), /UNIQUE/);
  assert.deepEqual(JSON.parse(db.prepare("SELECT preferred_modes_json FROM profiles WHERE user_id='u1'").get().preferred_modes_json), []);
  assert.throws(() => db.prepare("INSERT INTO invites (id,token_hash,max_uses,uses,expires_at,created_at) VALUES ('i0','hash',1,0,500,1)").run());
  assert.throws(() => db.prepare("INSERT INTO invites (id,token_hash,intended_email_hash,max_uses,uses,expires_at,created_at) VALUES ('i1','hash1',?,2,0,500,1)").run("a".repeat(64)));
  db.prepare("INSERT INTO invites (id,token_hash,intended_email_hash,max_uses,uses,expires_at,created_at) VALUES ('i2','hash2',?,1,0,500,1)").run("b".repeat(64));
  db.close();
});

test("relationships, private-game deletion policy, rating references and 90-day message retention data hold", () => {
  const db = migratedDb();
  addUser(db, "u1");
  addUser(db, "u2");
  db.prepare("INSERT INTO games (id,white_user_id,black_user_id,mode,base_ms,increment_ms,initial_fen,status,created_at) VALUES ('g1','u1','u2','human',60000,0,'start','active',1)").run();
  db.prepare("INSERT INTO game_events VALUES ('g1',1,'ev1','u1','move','{}',2)").run();
  db.prepare("INSERT INTO rating_pools VALUES ('u1','blitz',1500,350,0.06,0,NULL,1,'glicko2-v1',3)").run();
  db.prepare("INSERT INTO conversations VALUES ('c1',1,NULL)").run();
  db.prepare("INSERT INTO conversation_members VALUES ('c1','u1',1,NULL,NULL),('c1','u2',1,NULL,NULL)").run();
  db.prepare("INSERT INTO friendship_requests VALUES ('fr-social','u1','u2','accepted',1,1)").run();
  db.prepare("INSERT INTO friendships VALUES ('u1','u2',1)").run();
  db.prepare("INSERT INTO blocks VALUES ('u1','u2',1,NULL)").run();
  db.prepare("INSERT INTO messages (id,conversation_id,sender_id,client_message_id,body,created_at,purge_after) VALUES ('m1','c1','u1','cm1','test only',1000,7776001000)").run();
  assert.equal(db.prepare("SELECT purge_after-created_at AS retention FROM messages WHERE id='m1'").get().retention, 90 * 24 * 60 * 60 * 1000);
  assert.equal(db.prepare("SELECT count(*) AS n FROM game_events WHERE game_id='g1'").get().n, 1);
  db.prepare("INSERT INTO rating_events (id,game_id,user_id,pool_key,before_rating,after_rating,before_deviation,after_deviation,before_volatility,after_volatility,algorithm_version,config_version,event_kind,created_at) VALUES ('re1','g1','u2','blitz',1500,1490,350,345,0.06,0.06,'glicko2-v1','test','result',3)").run();
  db.prepare("DELETE FROM app_users WHERE id='u1'").run();
  db.prepare("DELETE FROM app_users WHERE id='u2'").run();
  assert.equal(db.prepare("SELECT white_user_id,black_user_id FROM games WHERE id='g1'").get().white_user_id, null);
  assert.equal(db.prepare("SELECT black_user_id FROM games WHERE id='g1'").get().black_user_id, null);
  assert.equal(db.prepare("SELECT user_id FROM rating_events WHERE id='re1'").get().user_id, null);
  assert.equal(db.prepare("SELECT count(*) AS n FROM game_events WHERE game_id='g1'").get().n, 1);
  assert.equal(db.prepare("SELECT count(*) AS n FROM messages").get().n, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM friendship_requests").get().n, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM friendships").get().n, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM blocks").get().n, 0);
  db.close();
});

test("the actual Worker runtime serves health routes and hides unknown routes", async () => {
  const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
  const runtimeConfig = "verification/p0/wrangler.runtime.toml";
  const persistTo = "verification/p0/wrangler-state/p0-runtime-" + Date.now();
  const wrangler = join(projectRoot, "node_modules/wrangler/bin/wrangler.js");
  const portServer = createServer();
  await new Promise((resolve) => portServer.listen(0, "127.0.0.1", resolve));
  const port = portServer.address().port;
  await new Promise((resolve) => portServer.close(resolve));
  const localConfig = join(projectRoot, "verification/p0/wrangler-home");
  await mkdir(localConfig, { recursive: true });
  const child = spawn(process.execPath, [wrangler, "--config", runtimeConfig, "dev", "--local", "--persist-to", persistTo, "--ip", "127.0.0.1", "--port", String(port), "--var", "APP_ENV:test"], {
    cwd: projectRoot,
    env: { ...process.env, XDG_CONFIG_HOME: localConfig, XDG_CACHE_HOME: localConfig, APPDATA: localConfig, LOCALAPPDATA: localConfig },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let logs = "";
  child.stdout.on("data", (chunk) => { logs += chunk; });
  child.stderr.on("data", (chunk) => { logs += chunk; });
  const base = `http://127.0.0.1:${port}`;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      if (child.exitCode !== null) throw new Error(`Wrangler Worker exited before readiness (${child.exitCode}): ${logs}`);
      try {
        const response = await fetch(`${base}/api/v1/health`, { signal: AbortSignal.timeout(1000) });
        if (response.ok) { ready = true; break; }
      } catch {}
      await delay(500);
    }
    assert.ok(ready, `Wrangler Worker did not become ready: ${logs}`);
    const health = await fetch(`${base}/api/v1/health`);
    assert.deepEqual(await health.json(), { status: "ok", environment: "test" });
    const database = await fetch(`${base}/api/v1/health/database`);
    assert.deepEqual(await database.json(), { status: "ok", database: "reachable" });
    const missing = await fetch(`${base}/private-data`);
    assert.equal(missing.status, 404);
  } finally {
    child.kill("SIGINT");
    await Promise.race([new Promise((resolve) => child.once("exit", resolve)), delay(5000)]);
  }
});
