import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "../board/node_modules/jsdom/lib/api.js";

const html = await readFile(new URL("../../index.html", import.meta.url), "utf8");

test("profile view exposes login, invite signup and session-aware profile controls", async () => {
  const dom = new JSDOM(html, { url: "https://local.test/#profile", pretendToBeVisual: true });
  const { window } = dom;
  window.scrollTo = () => {};
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.history = window.history;
  globalThis.FormData = window.FormData;
  let signedIn = false;
  const user = { id: "local-user", handle: "p-local", status: "active", role: "member", displayName: "Test User", bio: "", visibility: "group", showPresence: false };
  globalThis.fetch = async (path, options = {}) => {
    if (path === "/api/v1/me") return signedIn ? Response.json({ user }) : Response.json({ error: "unauthorized" }, { status: 401 });
    if (path === "/api/auth/sign-in/email") { signedIn = true; return Response.json({ token: "opaque-test-only" }); }
    if (path === "/api/auth/sign-out") { signedIn = false; return Response.json({ success: true }); }
    if (path === "/api/auth/sign-up/email") return Response.json({ error: "FORBIDDEN" }, { status: 403 });
    return Response.json({ error: "not_found" }, { status: 404 });
  };
  await import(`../../src/app.mjs?auth-ui=${Date.now()}`);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(window.document.querySelector("#auth-panel").hidden, false);
  assert.equal(window.document.querySelector("#login-form input[name=email]").type, "email");
  assert.ok(window.document.querySelector("#register-form input[name=invite]"));

  const login = window.document.querySelector("#login-form");
  login.elements.email.value = "test@example.test";
  login.elements.password.value = "Test-only-Password-93!";
  login.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(window.document.querySelector("#account-panel").hidden, false);
  assert.equal(window.document.querySelector("#account-name").textContent, "Test User");
  assert.equal(window.document.querySelector("#profile-form").elements.displayName.value, "Test User");

  window.document.querySelector("#logout-button").click();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(window.document.querySelector("#account-panel").hidden, true);
  assert.match(window.document.querySelector("#auth-message").textContent, /abgemeldet/i);
  dom.window.close();
});
