import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "../board/node_modules/jsdom/lib/api.js";

const html = await readFile(new URL("../../index.html", import.meta.url), "utf8");
const css = await readFile(new URL("../../src/style.css", import.meta.url), "utf8");

test("desktop and mobile links open each of the seven distinct views", async () => {
  const dom = new JSDOM(html, { url: "https://local.test/#home", pretendToBeVisual: true });
  const { window } = dom;
  window.scrollTo = () => {};
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.history = window.history;
  await import(`../../src/app.mjs?test=${Date.now()}`);

  const routeNames = ["home", "play", "puzzles", "learn", "analysis", "profile", "settings"];
  for (const route of routeNames) {
    const desktop = window.document.querySelector(`.sidebar [data-route="${route}"]`);
    const mobile = window.document.querySelector(`.mobile-nav [data-route="${route}"]`);
    assert.ok(desktop, `desktop navigation contains ${route}`);
    assert.ok(mobile, `mobile navigation contains ${route}`);
    assert.equal(desktop.getAttribute("href"), `#${route}`);
    assert.equal(mobile.getAttribute("href"), `#${route}`);

    window.location.hash = `#${route}`;
    window.dispatchEvent(new window.HashChangeEvent("hashchange"));
    assert.equal(window.document.querySelectorAll("[data-view]:not([hidden])").length, 1);
    assert.equal(window.document.querySelector(`[data-view="${route}"]`).hidden, false);
    assert.equal(desktop.getAttribute("aria-current"), "page");
    assert.equal(mobile.getAttribute("aria-current"), "page");
    assert.match(window.document.title, /· Karo$/);
  }
  for (const [route, view] of [["openings", "learn"], ["friends", "profile"]]) {
    for (const selector of [".sidebar", ".mobile-nav"]) assert.ok(window.document.querySelector(`${selector} [data-route="${route}"]`));
    window.location.hash = `#${route}`; window.dispatchEvent(new window.HashChangeEvent("hashchange"));
    assert.equal(window.document.querySelectorAll("[data-view]:not([hidden])").length, 1);
    assert.equal(window.document.querySelector(`[data-view="${view}"]`).hidden, false);
    assert.equal(window.document.activeElement, window.document.querySelector(`[data-view="${view}"] h1`));
    assert.equal(window.document.querySelector(`[data-route="${route}"][aria-current="page"]`) !== null, true);
  }
  window.localStorage.setItem("karo.local-matches.v1", JSON.stringify({active:"m1",matches:[{id:"m1",mode:"bot",createdAt:1,game:{result:null}}]}));
  window.localStorage.setItem("karo.learning.v1", JSON.stringify({started:["lesson-a"],reviewQueue:["task-a"]}));
  window.location.hash = "#home"; window.dispatchEvent(new window.HashChangeEvent("hashchange"));
  assert.match(window.document.querySelector("#dashboard-data").textContent, /Laufende lokale Partien/);
  assert.match(window.document.querySelector("#dashboard-data").textContent, /Wiederholungen öffnen/);
  dom.window.close();
});

test("unknown hashes fall back to home and the mobile menu can scroll all items", async () => {
  const dom = new JSDOM(html, { url: "https://local.test/#unknown" });
  const { window } = dom;
  window.scrollTo = () => {};
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.history = window.history;
  await import(`../../src/app.mjs?fallback=${Date.now()}`);
  assert.equal(window.location.hash, "#home");
  assert.equal(window.document.querySelector("[data-view=home]").hidden, false);
  assert.match(css, /overflow-x:\s*auto/);
  assert.match(css, /grid-template-columns:\s*repeat\(9/);
  assert.match(css, /:focus-visible/);
  dom.window.close();
});


