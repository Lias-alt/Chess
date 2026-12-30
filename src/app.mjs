import { bindAudioUnlock, playChessSound } from "./chess-audio.mjs";
import { initChessUi } from "./chess-ui.mjs";
import { initOnlinePlay, pauseOnlinePlay } from "./online-ui.mjs";
import { initLearning } from "./learning-ui.mjs";
import { initOpenings } from "./openings-ui.mjs";
import { initPuzzles } from "./puzzle-ui.mjs";
import { initAnalysis, stopAnalysis } from "./analysis-ui.mjs";
import { initLocalHistory } from "./profile-history-ui.mjs";
import { initLocalProfiles } from "./local-profiles-ui.mjs";
import { initTournaments } from "./tournament-ui.mjs";
import { initPreferences } from "./preferences-ui.mjs";
import { initSocial } from "./social-ui.mjs";
import { initDashboard } from "./dashboard-ui.mjs";
import { initPlayHub } from "./play-hub-ui.mjs";

const routeIds = new Set(["home", "play", "puzzles", "learn", "openings", "analysis", "profile", "friends", "settings"]);
const routeViews = { openings: "learn", friends: "profile" };

export function currentRoute(hash = window.location.hash) {
  const candidate = hash.replace(/^#/, "");
  return routeIds.has(candidate) ? candidate : "home";
}

export function renderRoute(route = currentRoute()) {
  const activeRoute = routeIds.has(route) ? route : "home";
  const activeView = routeViews[activeRoute] ?? activeRoute;
  if (activeRoute !== "analysis") stopAnalysis(document);
  if (activeRoute !== "play") pauseOnlinePlay();
  document.documentElement.dataset.route = activeRoute;
  document.querySelectorAll("[data-view]").forEach((view) => {
    view.hidden = view.dataset.view !== activeView;
  });

  document.querySelectorAll("[data-route]").forEach((link) => {
    const active = link.dataset.route === activeRoute;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const moreBtn = document.querySelector("#mobile-more-btn");
  if (moreBtn) {
    const inMore = ["openings", "analysis", "profile", "friends", "settings"].includes(activeRoute);
    moreBtn.classList.toggle("active", inMore);
    if (inMore) moreBtn.setAttribute("aria-current", "true");
    else moreBtn.removeAttribute("aria-current");
  }

  document.title = `${activeRoute === "openings" ? "Eröffnungen" : activeRoute === "friends" ? "Freunde" : document.querySelector(`[data-view="${activeView}"] h1`)?.textContent ?? "Startseite"} · Karo`;
  if (activeRoute === "home") {
    let storage; try { storage = window.localStorage; } catch { storage = null; }
    initDashboard(document, storage);
  }
  if (activeRoute === "play") {
    initOnlinePlay(document);
    initChessUi(document);
    let storage;
    try { storage = window.localStorage; } catch { storage = null; }
    initTournaments(document, storage);
    initPlayHub(document, storage);
  }
  if (activeRoute === "analysis") initAnalysis(document);
  if (["settings", "home"].includes(activeRoute)) {
    let storage;
    try { storage = window.localStorage; } catch { storage = null; }
    initPreferences(document, storage);
  }
  if (activeRoute === "profile") {
    let storage;
    try { storage = window.localStorage; } catch { storage = null; }
    initLocalProfiles(document, storage);
    initSocial(document);
    initLocalHistory(document);
    document.querySelector("#local-profiles").hidden = false;
    document.querySelector("#local-history").hidden = false;
    document.querySelector("#server-social").hidden = false;
  }
  if (activeRoute === "friends") {
    let storage; try { storage = window.localStorage; } catch { storage = null; }
    initLocalProfiles(document, storage); initSocial(document); initLocalHistory(document);
    document.querySelector("#local-profiles").hidden = true;
    document.querySelector("#local-history").hidden = true;
    document.querySelector("#server-social").hidden = false;
  }
  if (["profile", "friends"].includes(activeRoute)) {
    document.querySelector("#profile-page-title").textContent = activeRoute === "friends" ? "Freunde" : "Profil";
    document.querySelector("#profile-page-title").parentElement.querySelector(".page-lead").textContent = activeRoute === "friends" ? "Freundschaften innerhalb deines eingeladenen Spielkreises." : "Dein privates Konto und deine lokalen Profile.";
  }
  if (["learn", "openings"].includes(activeRoute)) {
    let storage;
    try { storage = window.localStorage; } catch { storage = null; }
    initLearning(document, storage);
    initOpenings(document, storage);
    const learningRoot = document.querySelector("#learning-module"), openingRoot = document.querySelector("#opening-module");
    const entry = document.querySelector("#opening-entry-button");
    if (entry && openingRoot && learningRoot && !entry.dataset.ready) {
      entry.dataset.ready = "true";
      entry.addEventListener("click", () => { learningRoot.hidden = true; entry.hidden = true; openingRoot.hidden = false; });
      openingRoot.addEventListener("click", (event) => { if (event.target.closest("[data-back-to-courses]")) { if (window.location.hash === "#openings") window.location.hash = "#learn"; else { openingRoot.hidden = true; learningRoot.hidden = false; entry.hidden = false; } } });
    }
    if (activeRoute === "openings") { learningRoot.hidden = true; entry.hidden = true; openingRoot.hidden = false; }
    else { learningRoot.hidden = false; entry.hidden = false; openingRoot.hidden = true; }
    document.querySelector("#learn-page-title").textContent = activeRoute === "openings" ? "Eröffnungen" : "Lernen";
    document.querySelector("#learn-page-title").parentElement.querySelector(".page-lead").textContent = activeRoute === "openings" ? "Entdecke Eröffnungen, baue dein Repertoire auf und übe deine Varianten." : "Übe Schachideen Schritt für Schritt am Brett.";
  }
  if (activeRoute === "puzzles") {
    let storage;
    try { storage = window.localStorage; } catch { storage = null; }
    initPuzzles(document, storage);
  }
  return activeRoute;
}

function navigate() {
  const route = currentRoute();
  renderRoute(route);
  const view = routeViews[route] ?? route;
  const heading = document.querySelector(`[data-view="${view}"] h1`);
  if (heading) heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

const api = async (path, options = {}) => {
  const response = await fetch(path, { credentials: "same-origin", ...options,
    headers: { ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers ?? {}) } });
  let payload = null;
  try { payload = await response.json(); } catch {}
  if (!response.ok) {
    const error = new Error(payload?.error ?? "request_failed");
    error.status = response.status;
    throw error;
  }
  return payload;
};
let pendingBootstrapToken = "";

const authErrorText = (error) => ({
  unauthorized: "Bitte melde dich erneut an.",
  FORBIDDEN: "Die Einladung ist ungültig, abgelaufen oder für eine andere E-Mail-Adresse ausgestellt.",
  forbidden: "Dafür fehlen die erforderlichen Rechte.",
  bootstrap_unavailable: "Die einmalige Admin-Einrichtung ist nicht verfügbar.",
  last_admin: "Das letzte aktive Administratorkonto kann nicht gesperrt werden.",
  invite_not_revocable: "Diese Einladung wurde bereits verwendet oder widerrufen.",
  invalid_profile: "Bitte prüfe die Profilangaben.",
  INVALID_EMAIL_OR_PASSWORD: "E-Mail-Adresse oder Passwort ist nicht richtig.",
  USER_ALREADY_EXISTS: "Für diese E-Mail-Adresse besteht bereits ein Konto.",
  PASSWORD_TOO_SHORT: "Das Passwort muss mindestens 12 Zeichen lang sein.",
  request_failed: "Die Anfrage konnte nicht abgeschlossen werden.",
})[error?.message] ?? "Das hat gerade nicht funktioniert. Bitte prüfe deine Eingaben und versuche es erneut.";

function showAuthMessage(message, success = false) {
  const node = document.querySelector("#auth-message");
  if (!node) return;
  playChessSound(success ? "confirm" : "error", { win: window });
  node.textContent = message;
  node.classList.toggle("success", success);
  node.hidden = false;
  const welcomeStatus = document.querySelector("#welcome-status");
  if (welcomeStatus) welcomeStatus.textContent = message;
}

function setAuthStatus(text) {
  const node = document.querySelector("#auth-status");
  if (node) node.textContent = text;
}

function setAuthMode(mode) {
  const register = mode === "register";
  document.querySelector("#login-form").hidden = register;
  document.querySelector("#register-form").hidden = !register;
  document.querySelector("#login-tab").classList.toggle("active", !register);
  document.querySelector("#register-tab").classList.toggle("active", register);
  document.querySelector("#login-tab").setAttribute("aria-selected", String(!register));
  document.querySelector("#register-tab").setAttribute("aria-selected", String(register));
  document.querySelector("#auth-title").textContent = register ? "Einladung einlösen" : "Willkommen zurück";
  document.querySelector("#auth-message").hidden = true;
}

function renderAccount(user) {
  if (user) document.querySelector("#welcome-sign-in[open]")?.close();
  const EventConstructor = document.defaultView?.CustomEvent ?? globalThis.CustomEvent;
  if (EventConstructor) document.dispatchEvent(new EventConstructor("karo-auth-state", { detail: user ?? null }));
  document.querySelector("#auth-panel").hidden = Boolean(user);
  document.querySelector("#account-panel").hidden = !user;
  document.querySelector("#profile-placeholder").hidden = Boolean(user);
  setAuthStatus(user ? "Angemeldet" : "Nicht angemeldet");
  const profileButton = document.querySelector(".profile-label");
  const avatar = document.querySelector(".avatar");
  if (profileButton) profileButton.textContent = user ? user.displayName : "Anmelden";
  if (avatar) avatar.textContent = user ? (user.avatarKey || (user.displayName || "P").trim().charAt(0).toUpperCase()) : "P";
  if (!user) {
    document.querySelector("#admin-panel").hidden = true;
    updateFirstInviteAvailability();
    return;
  }
  document.querySelector("#account-name").textContent = user.displayName;
  document.querySelector("#account-handle").textContent = `@${user.handle}`;
  document.querySelector("#account-state").textContent = user.status === "active" ? "Konto aktiv" : "Konto gesperrt";
  const form = document.querySelector("#profile-form");
  form.elements.displayName.value = user.displayName ?? "";
  form.elements.avatarKey.value = user.avatarKey || "♞";
  for (const option of form.elements.preferredModes.options) option.selected = (user.preferredModes || []).includes(option.value);
  form.elements.bio.value = user.bio ?? "";
  form.elements.visibility.value = user.visibility ?? "group";
  form.elements.showPresence.checked = Boolean(user.showPresence);
  document.querySelector("#admin-panel").hidden = true;
  if (user.role === "admin") loadAdmin();
  else loadBootstrapForMember();
}

async function updateFirstInviteAvailability() {
  try {
    const state = await api("/api/v1/admin/first-invite-status");
    document.querySelector("#first-invite-box").hidden = !state.available;
  } catch { document.querySelector("#first-invite-box").hidden = true; }
}

async function loadBootstrapForMember() {
  try {
    const status = await api("/api/v1/admin/bootstrap-status");
    document.querySelector("#admin-panel").hidden = !status.available;
    document.querySelector("#bootstrap-box").hidden = !status.available;
    document.querySelector("#admin-tools").hidden = true;
    if (status.available && pendingBootstrapToken) document.querySelector("#bootstrap-form").elements.token.value = pendingBootstrapToken;
  } catch { document.querySelector("#admin-panel").hidden = true; }
}

async function refreshAccount() {
  try { renderAccount((await api("/api/v1/me")).user); }
  catch (error) {
    if (error.status === 401) {
      renderAccount(null);
      showFirstVisitSignIn();
    }
    else { renderAccount(null); showAuthMessage(authErrorText(error)); }
  }
}

let welcomeOffered = false;
function showFirstVisitSignIn() {
  const dialog = document.querySelector("#welcome-sign-in");
  const login = document.querySelector("#login-form");
  if (!dialog?.showModal || !login || welcomeOffered) return;
  const key = "karo.welcome-seen.v1";
  try { if (localStorage.getItem(key)) return; } catch { /* use the current visit */ }
  welcomeOffered = true;
  const origin = document.createComment("login form");
  login.before(origin);
  login.hidden = false;
  dialog.querySelector("#welcome-form").append(login);
  dialog.addEventListener("close", () => {
    origin.replaceWith(login);
    login.hidden = document.querySelector("#register-tab").classList.contains("active");
  }, { once: true });
  dialog.querySelector("[data-welcome-skip]").onclick = () => dialog.close();
  dialog.querySelector("[data-welcome-register]").onclick = () => {
    dialog.close();
    location.hash = "profile";
    document.querySelector("#register-tab").click();
  };
  dialog.showModal();
  try { localStorage.setItem(key, "1"); } catch { /* use the current visit */ }
}

async function loadAdmin() {
  try {
    const status = await api("/api/v1/admin/bootstrap-status");
    document.querySelector("#bootstrap-box").hidden = !status.available;
    document.querySelector("#admin-tools").hidden = status.available;
    if (status.available) return;
    const [invites, users] = await Promise.all([api("/api/v1/admin/invites"), api("/api/v1/admin/users")]);
    const inviteList = document.querySelector("#invite-list");
    inviteList.replaceChildren();
    for (const invite of invites.invites) {
      const row = document.createElement("div"); row.className = "admin-row";
      const copy = document.createElement("span"); copy.className = "admin-row-copy";
      const state = invite.revokedAt ? "Widerrufen" : invite.uses >= invite.maxUses ? "Verwendet" : invite.expiresAt <= Date.now() ? "Abgelaufen" : "Offen";
      copy.textContent = `${invite.emailBound ? "E-Mail-gebunden" : "Ohne E-Mail-Bindung"} · ${state} · gültig bis ${new Date(invite.expiresAt).toLocaleDateString("de-DE")}`;
      row.append(copy);
      if (!invite.revokedAt && invite.uses === 0 && invite.expiresAt > Date.now()) {
        const button = document.createElement("button"); button.className = "button button-secondary"; button.type = "button"; button.textContent = "Widerrufen";
        button.addEventListener("click", async () => { if (!confirm("Diese Einladung widerrufen?")) return; try { await api(`/api/v1/admin/invites/${invite.id}/revoke`, { method: "POST", body: "{}" }); await loadAdmin(); } catch (error) { showAuthMessage(authErrorText(error)); } });
        row.append(button);
      }
      inviteList.append(row);
    }
    if (!invites.invites.length) inviteList.textContent = "Noch keine Einladungen.";
    const userList = document.querySelector("#user-list"); userList.replaceChildren();
    for (const item of users.users) {
      const row = document.createElement("div"); row.className = "admin-row";
      const copy = document.createElement("span"); copy.className = "admin-row-copy"; copy.textContent = `${item.handle} · ${item.role === "admin" ? "Admin" : "Mitglied"} · ${item.status === "active" ? "Aktiv" : "Gesperrt"}`; row.append(copy);
      if (item.id !== (await api("/api/v1/me")).user.id) {
        const button = document.createElement("button"); button.className = "button button-secondary"; button.type = "button";
        const action = item.status === "active" ? "suspend" : "unsuspend"; button.textContent = action === "suspend" ? "Sperren" : "Entsperren";
        button.addEventListener("click", async () => { if (action === "suspend" && !confirm(`Konto @${item.handle} sperren und Sessions beenden?`)) return; try { await api(`/api/v1/admin/users/${item.id}/${action}`, { method: "POST", body: "{}" }); await loadAdmin(); } catch (error) { showAuthMessage(authErrorText(error)); } }); row.append(button);
      }
      userList.append(row);
    }
  } catch (error) { showAuthMessage(authErrorText(error)); }
}

function initializeAuthUi() {
  const login = document.querySelector("#login-form");
  if (!login) return;
  document.querySelector("#login-tab").addEventListener("click", () => setAuthMode("login"));
  document.querySelector("#register-tab").addEventListener("click", () => setAuthMode("register"));
  login.addEventListener("submit", async (event) => {
    event.preventDefault(); const data = Object.fromEntries(new FormData(login));
    const button = login.querySelector("button[type=submit]"); button.disabled = true;
    try { await api("/api/auth/sign-in/email", { method: "POST", body: JSON.stringify(data) }); showAuthMessage("Du bist angemeldet.", true); await refreshAccount(); }
    catch (error) { showAuthMessage(authErrorText(error)); } finally { button.disabled = false; }
  });
  document.querySelector("#register-form").addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.currentTarget; const data = Object.fromEntries(new FormData(form));
    const invite = data.invite; delete data.invite;
    const button = form.querySelector("button[type=submit]"); button.disabled = true;
    try { await api("/api/auth/sign-up/email", { method: "POST", headers: { "x-chess-invite": invite }, body: JSON.stringify(data) }); form.reset(); showAuthMessage("Konto erstellt und angemeldet.", true); await refreshAccount(); }
    catch (error) { showAuthMessage(authErrorText(error)); } finally { button.disabled = false; }
  });
  document.querySelector("#logout-button").addEventListener("click", async () => {
    try { await api("/api/auth/sign-out", { method: "POST", body: "{}" }); renderAccount(null); showAuthMessage("Du wurdest abgemeldet.", true); }
    catch (error) { showAuthMessage(authErrorText(error)); }
  });
  document.querySelector("#profile-form").addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.currentTarget;
    const data = { displayName: form.elements.displayName.value, avatarKey: form.elements.avatarKey.value, preferredModes: [...form.elements.preferredModes.selectedOptions].map(option => option.value), bio: form.elements.bio.value, visibility: form.elements.visibility.value, showPresence: form.elements.showPresence.checked };
    try { renderAccount((await api("/api/v1/me/profile", { method: "PATCH", body: JSON.stringify(data) })).user); showAuthMessage("Profil gespeichert.", true); }
    catch (error) { if (error.status === 401) renderAccount(null); showAuthMessage(authErrorText(error)); }
  });
  document.querySelector("#bootstrap-form").addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.currentTarget;
    try { await api("/api/v1/admin/bootstrap", { method: "POST", body: JSON.stringify({ token: form.elements.token.value }) }); form.reset(); pendingBootstrapToken = ""; showAuthMessage("Adminrolle wurde einmalig eingerichtet.", true); await refreshAccount(); }
    catch (error) { showAuthMessage(authErrorText(error)); }
  });
  document.querySelector("#first-invite-form").addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.currentTarget;
    pendingBootstrapToken = form.elements.bootstrapToken.value;
    try {
      const result = await api("/api/v1/admin/first-invite", { method: "POST", body: JSON.stringify({ email: form.elements.email.value, expiresInDays: 7, bootstrapToken: pendingBootstrapToken }) });
      const output = document.querySelector("#first-invite-token"); output.textContent = `Einladungscode (nur jetzt sichtbar): ${result.token}`; output.hidden = false;
      showAuthMessage("Die einmalige Einladung wurde erstellt. Registriere das erste Konto mit genau dieser E-Mail und Einladung.", true);
      form.elements.bootstrapToken.value = "";
      document.querySelector("#register-tab").click();
      document.querySelector("#register-form").elements.email.value = form.elements.email.value;
      document.querySelector("#register-form").elements.invite.value = result.token;
    } catch (error) { showAuthMessage(authErrorText(error)); }
  });
  document.querySelector("#invite-form").addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.currentTarget;
    try { const result = await api("/api/v1/admin/invites", { method: "POST", body: JSON.stringify({ email: form.elements.email.value, expiresInDays: Number(form.elements.expiresInDays.value) }) }); const output = document.querySelector("#new-invite-token"); output.textContent = `Einladungscode (nur jetzt sichtbar): ${result.token}`; output.hidden = false; form.reset(); await loadAdmin(); }
    catch (error) { showAuthMessage(authErrorText(error)); }
  });
  refreshAccount();
}

function initializeMoreNavDialog() {
  const btn = document.querySelector("#mobile-more-btn");
  const dlg = document.querySelector("#more-nav-dialog");
  const close = document.querySelector("#more-nav-close");
  if (!btn || !dlg || btn.dataset.bound) return;
  btn.dataset.bound = "true";
  btn.addEventListener("click", () => { if (typeof dlg.showModal === "function") dlg.showModal(); });
  close?.addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (event) => {
    if (event.target === dlg) { dlg.close(); return; }
    const link = event.target.closest("[data-more-link]");
    if (link) {
      const sub = link.dataset.openPlay;
      dlg.close();
      if (sub) {
        setTimeout(() => document.dispatchEvent(new CustomEvent("karo-open-play-subview", { detail: { screen: sub } })), 0);
      }
    }
  });
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (!routeIds.has(window.location.hash.slice(1))) {
    history.replaceState(null, "", "#home");
  }
  bindAudioUnlock(document);
  document.querySelector(".karo-hero-play")?.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    document.dispatchEvent(new window.CustomEvent("karo-open-play-subview", { detail: { screen: "hub" } }));
  });
  initializeMoreNavDialog();
  renderRoute();
  window.addEventListener("hashchange", navigate);
  initializeAuthUi();
}
