import { playChessSound } from "./chess-audio.mjs";
import { defaults, categories, boardThemes, pieceSets, readSettings, writeSettings, resetSetting, readNotices, writeNotices, relativeTime } from "./preferences.mjs";
import { KaroBoard } from "./karo-board.mjs";
import { createBackup, parseBackup, restoreBackup } from "./local-backup.mjs";

export function initPreferences(doc, storage) {
  const root = doc.querySelector("#settings-module"), noticeRoot = doc.querySelector("#notifications-module");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";
  const sound = kind => playChessSound(kind, { win: doc.defaultView });
  let settings = readSettings(storage), notices = readNotices(storage), filter = "all";
  const el = (tag, text = "", cls = "") => { const n = doc.createElement(tag); n.textContent = text; n.className = cls; return n; };
  const button = (text, fn) => { const n = el("button", text, "button button-secondary"); n.type = "button"; n.onclick = fn; return n; };
  const field = (text, control) => { const n = el("label", text); n.append(control); return n; };
  const select = (items, value) => { const n = el("select"); for (const [v, label] of items) { const o = el("option", label); o.value = v; n.append(o); } n.value = value; return n; };
  function apply() {
    doc.documentElement.dataset.contrast = settings.contrast;
    doc.documentElement.dataset.reducedMotion = String(settings.reducedMotion);
    doc.documentElement.style.setProperty("--user-font-scale", `${settings.fontScale}%`);
    doc.dispatchEvent(new doc.defaultView.CustomEvent("karo-preferences-changed", { detail: { ...settings } }));
  }
  const save = () => { if (!writeSettings(storage, settings)) { state.textContent = "Speichern fehlgeschlagen. Browser-Speicher nicht verfügbar."; apply(); sound("error"); } else { state.textContent = "Einstellungen gespeichert."; apply(); } };
  const state = el("p"); state.setAttribute("role", "status"); state.setAttribute("aria-live", "polite");
  let appearancePreview;
  function renderSettings() {
    appearancePreview?.destroy();
    root.replaceChildren(el("h2", "Lokale Einstellungen"), el("p", "Diese Einstellungen werden nur in diesem Browser gespeichert. Datenschutzoptionen werden erst mit Kontosynchronisierung wirksam.", "muted"));
    const display = el("section", "", "route-card analysis-panel"); display.append(el("h3", "Darstellung"));
    const scale = select([[100,"100%"],[110,"110%"],[125,"125%"],[150,"150%"],[200,"200%"]].map(([n,s]) => [String(n),s]), String(settings.fontScale));
    scale.setAttribute("aria-label", "Schriftgröße"); scale.onchange = () => { settings.fontScale = Number(scale.value); save(); };
    const contrast = select([["normal","Normal"],["high","Hoch" ]], settings.contrast); contrast.setAttribute("aria-label", "Kontrast"); contrast.onchange = () => { settings.contrast = contrast.value; save(); };
    display.append(field("Schriftgröße", scale), field("Kontrast", contrast)); root.append(display);
    const board = el("section", "", "route-card analysis-panel karo-appearance-panel");
    board.append(el("h3", "Brett und Figuren"));

    const gallery = el("div", "", "karo-appearance-gallery");
    const boardPreviewWrap = el("div", "", "karo-appearance-preview-col");
    const boardPreview = el("div", "", "board-appearance-preview");
    boardPreview.setAttribute("aria-label", "Live-Vorschau des Schachbretts");
    const previewCaption = el("p", `${boardThemes[settings.boardTheme]} · ${pieceSets[settings.pieceSet]}`, "karo-preview-caption");
    boardPreviewWrap.append(boardPreview, previewCaption);

    const pickers = el("div", "", "karo-appearance-pickers");
    const boardSelects = {};
    const syncCaption = () => {
      previewCaption.textContent = `${boardThemes[settings.boardTheme]} · ${pieceSets[settings.pieceSet]}`;
    };

    // Board Theme Visual Swatches + synced native select for accessibility
    const themeGroupWrap = el("div", "", "karo-picker-group");
    const themeHead = el("div", "", "karo-picker-head");
    const themeSelect = select(Object.entries(boardThemes), settings.boardTheme);
    themeSelect.setAttribute("aria-label", "Brettdesign");
    themeSelect.className = "karo-picker-select";
    themeHead.append(el("span", "Brettdesign", "karo-picker-label"), themeSelect);
    const themeGrid = el("div", "", "karo-swatch-grid");
    themeGrid.setAttribute("role", "radiogroup");
    themeGrid.setAttribute("aria-label", "Brettdesign wählen");
    const themeButtons = new Map();
    const themeDescriptions = {
      walnut: "Feine Holzmaserung",
      slate: "Randloser Naturstein",
      emerald: "Marmor mit Bronzekante",
      classic: "Turnierbrett schlicht",
    };
    const updateThemeSelection = () => {
      themeSelect.value = settings.boardTheme;
      for (const [key, btn] of themeButtons) {
        const active = key === settings.boardTheme;
        btn.classList.toggle("is-selected", active);
        btn.setAttribute("aria-checked", String(active));
      }
      syncCaption();
    };
    for (const [key, label] of Object.entries(boardThemes)) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = `karo-swatch-card karo-theme-swatch is-${key}`;
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(settings.boardTheme === key));
      btn.dataset.theme = key;
      const mini = el("span", "", `karo-mini-board is-${key}`);
      mini.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 4; i++) mini.append(el("span", "", (i === 0 || i === 3) ? "is-light" : "is-dark"));
      const txt = el("span", "", "karo-swatch-copy");
      txt.append(el("strong", label), el("span", themeDescriptions[key] ?? "", "karo-swatch-sub"));
      btn.append(mini, txt);
      btn.onclick = () => { settings.boardTheme = key; save(); updateThemeSelection(); };
      themeButtons.set(key, btn);
      themeGrid.append(btn);
    }
    themeSelect.onchange = () => { settings.boardTheme = themeSelect.value; save(); updateThemeSelection(); };
    boardSelects.boardTheme = updateThemeSelection;
    themeGroupWrap.append(themeHead, themeGrid);

    // Piece Set Visual Cards + synced native select
    const pieceGroupWrap = el("div", "", "karo-picker-group");
    const pieceHead = el("div", "", "karo-picker-head");
    const pieceSelect = select(Object.entries(pieceSets), settings.pieceSet);
    pieceSelect.setAttribute("aria-label", "Figurensatz");
    pieceSelect.className = "karo-picker-select";
    pieceHead.append(el("span", "Figurensatz", "karo-picker-label"), pieceSelect);
    const pieceGrid = el("div", "", "karo-swatch-grid karo-piece-grid");
    pieceGrid.setAttribute("role", "radiogroup");
    pieceGrid.setAttribute("aria-label", "Figurensatz wählen");
    const pieceButtons = new Map();
    const pieceDescriptions = {
      "staunton-pro": "Ausgewogen & klar",
      "wood-sculpt": "Plastisch gedrechselt",
      "modern-geo": "Architektonisch modern",
    };
    const updatePieceSelection = () => {
      pieceSelect.value = settings.pieceSet;
      for (const [key, btn] of pieceButtons) {
        const active = key === settings.pieceSet;
        btn.classList.toggle("is-selected", active);
        btn.setAttribute("aria-checked", String(active));
      }
      syncCaption();
    };
    const svgNs = "http://www.w3.org/2000/svg";
    for (const [key, label] of Object.entries(pieceSets)) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "karo-swatch-card karo-piece-swatch";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(settings.pieceSet === key));
      btn.dataset.pieceSet = key;
      const previewStrip = el("span", "", "karo-piece-strip");
      previewStrip.setAttribute("aria-hidden", "true");
      for (const sym of ["wk", "wq", "bn"]) {
        const s = doc.createElementNS(svgNs, "svg");
        s.setAttribute("viewBox", "0 0 40 40");
        s.setAttribute("width", "34");
        s.setAttribute("height", "34");
        const u = doc.createElementNS(svgNs, "use");
        const href = `/src/assets/pieces/${key}.svg#${sym}`;
        u.setAttribute("href", href);
        u.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", href);
        s.append(u);
        previewStrip.append(s);
      }
      const txt = el("span", "", "karo-swatch-copy");
      txt.append(el("strong", label), el("span", pieceDescriptions[key] ?? "", "karo-swatch-sub"));
      btn.append(previewStrip, txt);
      btn.onclick = () => { settings.pieceSet = key; save(); updatePieceSelection(); };
      pieceButtons.set(key, btn);
      pieceGrid.append(btn);
    }
    pieceSelect.onchange = () => { settings.pieceSet = pieceSelect.value; save(); updatePieceSelection(); };
    boardSelects.pieceSet = updatePieceSelection;
    pieceGroupWrap.append(pieceHead, pieceGrid);

    pickers.append(themeGroupWrap, pieceGroupWrap);
    gallery.append(boardPreviewWrap, pickers);
    board.append(gallery);
    updateThemeSelection();
    updatePieceSelection();

    const boardOptionsHeading = el("h4", "Spielbedienung", "karo-settings-subhead");
    board.append(boardOptionsHeading);
    for (const [key,label] of [["boardCoordinates","Brettkoordinaten"],["showLegalTargets","Legale Zielfelder anzeigen"],["highlightMoves","Letzten Zug hervorheben"],["autoRotate","Brett nach jedem Zug drehen"]]) {
      const checkbox = doc.createElement("input"); checkbox.type="checkbox"; checkbox.checked=settings[key]; checkbox.onchange=()=>{settings[key]=checkbox.checked;save();};
      board.append(field(label, checkbox));
    }
    const liveBadges = select([["bots","Nur gegen Bots (Standard)"],["always","Gegen Bots und Freunde"],["off","Aus (nur in der Analyse)"]], settings.liveMoveBadges ?? "bots");
    liveBadges.setAttribute("aria-label", "Kurze Zug-Symbole im Spiel");
    liveBadges.onchange = () => { settings.liveMoveBadges = liveBadges.value; save(); };
    board.append(field("Kurze Zug-Symbole im Spiel", liveBadges), el("p", "Zeigt während der Partie nur ein kurzes Symbol am Feld (ohne Stimme und ohne Text). Abschaltbar für volle Ruhe am Brett.", "small muted"));
    const coachVoice = select([
      ["Charon", "Charon · Warm & ruhig (Standard)"],
      ["Fenrir", "Fenrir · Klar & direkt"],
      ["Puck", "Puck · Lebendig & motivierend"],
      ["Kore", "Kore · Freundlich & klar"],
      ["Zephyr", "Zephyr · Sanft & gelassen"],
    ], settings.coachVoice ?? "Charon");
    coachVoice.setAttribute("aria-label", "Karo-Coach-Stimme");
    coachVoice.onchange = () => { settings.coachVoice = coachVoice.value; save(); };
    const autoSpeak = doc.createElement("input");
    autoSpeak.type = "checkbox";
    autoSpeak.checked = Boolean(settings.coachAutoSpeak);
    autoSpeak.onchange = () => { settings.coachAutoSpeak = autoSpeak.checked; save(); };
    board.append(
      field("Karo-Coach-Stimme (in Analyse)", coachVoice),
      field("Coach liest in der Partieanalyse vor", autoSpeak),
      el("p", "Während einer laufenden Partie bleibt der Coach still. Die Sprachausgabe ist nur in der nachgelagerten Partieanalyse aktiv.", "small muted"),
    );
    root.append(board);
    appearancePreview = new KaroBoard(boardPreview, {
      position: "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 8",
      style: { showCoordinates: settings.boardCoordinates, animationDuration: 0 },
    });
    const audio = el("section", "", "route-card analysis-panel");
    const enabled = doc.createElement("input");
    enabled.type = "checkbox"; enabled.checked = settings.sound;
    enabled.onchange = () => { settings.sound = enabled.checked; save(); if (settings.sound) sound("confirm"); };
    audio.append(el("h3", "Ton"), field("Alle Töne und Sprachausgabe", enabled));
    for (const [key, label] of [["gameVolume", "Spiel, Training und Coach"], ["uiVolume", "Oberfläche und Hinweise"]]) {
      const slider = doc.createElement("input"), value = el("span");
      slider.type = "range"; slider.min = "0"; slider.max = "100"; slider.step = "1";
      slider.value = String(settings[key]); slider.dataset.volume = key;
      slider.setAttribute("aria-label", label);
      const displayLevel = () => {
        value.textContent = " " + slider.value + " %";
        slider.setAttribute("aria-valuetext", value.textContent.trim());
      };
      displayLevel();
      slider.oninput = () => { displayLevel(); settings[key] = Number(slider.value); save(); };
      slider.onchange = () => sound(key === "uiVolume" ? "confirm" : "move");
      const row = field(label, slider); row.append(value); audio.append(row);
    }
    const preview = el("div", "", "chess-actions");
    for (const [label, cue] of [["Zug anhören", "move"], ["Schlag anhören", "capture"], ["Zeitwarnung anhören", "lowTime"], ["Menüton anhören", "menuOpen"]]) {
      preview.append(button(label, () => {
        if (!settings.sound) state.textContent = "Aktiviere den Ton, um die Hörprobe abzuspielen.";
        else if (!(cue === "menuOpen" ? settings.uiVolume : settings.gameVolume)) state.textContent = "Erhöhe die Lautstärke für diese Hörprobe.";
        else if (sound(cue)) state.textContent = "";
      }));
    }
    audio.append(preview);
    root.append(audio);
    const access = el("section", "", "route-card analysis-panel"); access.append(el("h3", "Animationen und Barrierefreiheit"));
    const reduced = doc.createElement("input"); reduced.type="checkbox"; reduced.checked=settings.reducedMotion; reduced.onchange=()=>{settings.reducedMotion=reduced.checked;save();};
    access.append(field("Bewegung reduzieren", reduced), el("p", "Die Systemeinstellung für reduzierte Bewegung wird ebenfalls berücksichtigt.", "muted")); root.append(access);
    const privacy = el("section", "", "route-card analysis-panel"); privacy.append(el("h3", "Datenschutz und Sichtbarkeit"));
    const visibility = select([["group","Eingeladene Gruppe"],["private","Nur ich"]], settings.visibility); visibility.onchange=()=>{settings.visibility=visibility.value;save();};
    const presence=doc.createElement("input"); presence.type="checkbox"; presence.checked=settings.presence; presence.onchange=()=>{settings.presence=presence.checked;save();};
    privacy.append(field("Gewünschte Profilsichtbarkeit (lokale Auswahl)", visibility),field("Anwesenheit zeigen (lokale Auswahl)",presence),el("p","Diese Auswahl ändert keine serverseitigen Zugriffsrechte.","muted")); root.append(privacy);
    const categoriesPanel=el("section","","route-card analysis-panel"); categoriesPanel.append(el("h3","Benachrichtigungen"));
    for (const category of categories) { const c=doc.createElement("input"); c.type="checkbox";c.checked=settings.notifications[category];c.onchange=()=>{settings.notifications[category]=c.checked;save();renderNotices();}; categoriesPanel.append(field(({game:"Partien",social:"Soziales",learning:"Lernen",system:"System"})[category],c)); }
    categoriesPanel.append(button("Benachrichtigungsliste leeren",()=>{notices=[];writeNotices(storage,notices);renderNotices();}));root.append(categoriesPanel,state);
    const dataPanel=el("section","","route-card analysis-panel");dataPanel.append(el("h3","Lokale Daten sichern"),el("p","Das Backup enthält lokale Partien, Repertoire, Lern- und Rätselstand, Einstellungen und lokale Profile. Konten und Sitzungsschlüssel sind ausgeschlossen.","muted"));
    const backupStatus=el("p");backupStatus.setAttribute("role","status");backupStatus.setAttribute("aria-live","polite");
    dataPanel.append(button("Backup herunterladen",()=>{try{const backup=createBackup(storage);const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});const link=doc.createElement("a");link.href=URL.createObjectURL(blob);link.download=`karo-backup-${backup.createdAt.slice(0,10)}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);backupStatus.textContent="Backup-Datei wurde erstellt.";}catch(error){backupStatus.textContent=error.message;}}));
    const file=doc.createElement("input");file.type="file";file.accept="application/json,.json";file.setAttribute("aria-label","Backup-Datei auswählen");
    file.onchange=async()=>{const chosen=file.files?.[0];if(!chosen)return;try{const backup=parseBackup(await chosen.text());const keys=Object.keys(backup.data);if(!doc.defaultView.confirm(`Backup vom ${new Date(backup.createdAt).toLocaleString()} mit ${keys.length} Datengruppen wiederherstellen? Vorhandene Datengruppen werden nicht überschrieben.`)){backupStatus.textContent="Wiederherstellung abgebrochen.";return;}const result=restoreBackup(storage,backup);backupStatus.textContent=result.conflicts.length?`Nicht importiert: Bereits vorhandene Daten (${result.conflicts.join(", ")}). Es wurde nichts geändert.`:`${result.restored.length} Datengruppen wiederhergestellt. Bitte die Seite neu laden.`;}catch(error){backupStatus.textContent=`Import fehlgeschlagen: ${error.message}`;}finally{file.value="";}};
    dataPanel.append(field("Backup-Datei wiederherstellen",file),backupStatus);root.append(dataPanel);
    const reset=el("section","","route-card analysis-panel"); reset.append(el("h3","Standardeinstellungen"));
    const settingLabels = { fontScale: "Schriftgröße", contrast: "Kontrast", reducedMotion: "Bewegung reduzieren", sound: "Alle Töne", gameVolume: "Spiellautstärke", uiVolume: "Oberflächenlautstärke", boardTheme: "Brettdesign", pieceSet: "Figurensatz", boardCoordinates: "Brettkoordinaten", showLegalTargets: "Legale Zielfelder", highlightMoves: "Letzten Zug hervorheben", autoRotate: "Brett drehen", liveMoveBadges: "Live-Zugbewertungen", coachVoice: "Karo-Coach-Stimme", coachAutoSpeak: "Coach automatisch vorlesen", visibility: "Sichtbarkeit", presence: "Anwesenheit", notifications: "Benachrichtigungen" };
    const key=select(Object.keys(defaults).map((k)=>[k, settingLabels[k] ?? k]),"fontScale");
    reset.append(field("Einstellung auswählen",key),button("Auswahl zurücksetzen",()=>{settings=resetSetting(storage,settings,key.value);save();renderSettings();}),button("Alle lokalen Einstellungen zurücksetzen",()=>{settings=JSON.parse(JSON.stringify(defaults));save();renderSettings();}));root.append(reset);
  }
  let serverNotices = [], serverState = "loading", inboxVersion = 0;
  async function loadServerNotices() {
    const version = ++inboxVersion;
    const seen = new Set(serverNotices.map(n => n.id));
    const hadInbox = serverState === "ready";
    try {
      const response = await fetch("/api/v1/notifications", { credentials: "same-origin" });
      const payload = response.ok ? await response.json() : null;
      if (version !== inboxVersion) return;
      if (response.status !== 401 && !response.ok) throw new Error();
      serverNotices = Array.isArray(payload?.notifications) ? payload.notifications : [];
      serverState = response.status === 401 ? "signed-out" : "ready";
    } catch {
      if (version !== inboxVersion) return;
      serverState = "error";
      serverNotices = [];
    }
    if (hadInbox && settings.notifications.social && serverNotices.some(n => !n.readAt && !seen.has(n.id))) sound("notification");
    renderNotices();
  }
  function renderNotices(announcement = "") {
    if (!noticeRoot) return;
    const heading=el("h2","Lokale Benachrichtigungen");heading.tabIndex=-1;
    const status=el("p",announcement);status.setAttribute("role","status");status.setAttribute("aria-live","polite");
    noticeRoot.replaceChildren(heading,el("p","Lokale Hinweise und geschützte Benachrichtigungen deines angemeldeten Kontos werden getrennt angezeigt.","muted"));
    const actions=el("div","","chess-actions");const markAll=button("Alle als gelesen markieren",()=>{notices=notices.map((n)=>({...n,read:true}));writeNotices(storage,notices);renderNotices("Alle lokalen Benachrichtigungen als gelesen markiert.");noticeRoot.querySelector("[data-action=mark-all]")?.focus();});markAll.dataset.action="mark-all";actions.append(markAll);
    const remoteAction=async(path,method,body)=>{const response=await fetch(path,{method,credentials:"same-origin",headers:body?{"content-type":"application/json"}:{},body:body?JSON.stringify(body):undefined});if(!response.ok)throw new Error("Serveraktion fehlgeschlagen.");await loadServerNotices();};
    const serverRead=button("Serverhinweise als gelesen markieren",async()=>{try{await remoteAction("/api/v1/notifications/read-all","POST",{});}catch{serverState="error";renderNotices("Serverhinweise konnten nicht aktualisiert werden.");}});
    const serverDelete=button("Alle Serverhinweise löschen",async()=>{if(!doc.defaultView.confirm("Alle Serverbenachrichtigungen dieses Kontos löschen?"))return;try{await remoteAction("/api/v1/notifications","DELETE",{});}catch{serverState="error";renderNotices("Serverhinweise konnten nicht gelöscht werden.");}});
    actions.append(serverRead,serverDelete);
    const category=select([["all","Alle Kategorien"],...categories.map((c)=>[c,({game:"Partien",social:"Soziales",learning:"Lernen",system:"System"})[c]])],filter);category.onchange=()=>{filter=category.value;renderNotices();};noticeRoot.append(actions,field("Kategorie",category));
    const localShown=notices.filter((n)=>(filter==="all"||n.category===filter)&&settings.notifications[n.category]);
    const remoteShown=serverNotices.filter((n)=>(filter==="all"||filter==="social")&&settings.notifications.social);
    if(serverState==="loading")noticeRoot.append(el("p","Serverbenachrichtigungen werden geladen…","muted"));
    if(serverState==="error")noticeRoot.append(el("p","Serverbenachrichtigungen konnten nicht geladen werden. Bitte später erneut versuchen.","muted"));
    if(serverState==="signed-out")noticeRoot.append(el("p","Melde dich an, um geschützte Freundschaftsbenachrichtigungen zu laden.","muted"));
    if (!localShown.length&&!remoteShown.length&&serverState!=="loading"&&serverState!=="error") noticeRoot.append(el("p","Keine Benachrichtigungen in dieser Auswahl."));
    for(const notice of remoteShown){const card=el("article","","route-card learning-card");card.dataset.serverNoticeId=notice.id;const title=el("h3",notice.type==="friend_request"?"Neue Freundschaftsanfrage":"Benachrichtigung");title.tabIndex=-1;card.append(el("p","Serverbenachrichtigung","muted"),title,el("p",`${notice.readAt?"Gelesen":"Ungelesen"} · ${relativeTime(notice.createdAt)}`));const open=button("Freunde öffnen",async()=>{try{if(!notice.readAt)await remoteAction(`/api/v1/notifications/${encodeURIComponent(notice.id)}`,"PATCH",{action:"read"});}catch{serverState="error";renderNotices("Hinweis konnte nicht als gelesen markiert werden.");}doc.defaultView.location.hash="#friends";});const remove=button("Serverhinweis löschen",async()=>{try{await remoteAction(`/api/v1/notifications/${encodeURIComponent(notice.id)}`,"DELETE");}catch{serverState="error";renderNotices("Serverhinweis konnte nicht gelöscht werden.");}});card.append(open,remove);noticeRoot.append(card);}
    for (const notice of localShown) {
      const card=el("article","","route-card learning-card");card.dataset.noticeId=notice.id;const title=el("h3",notice.title);title.tabIndex=-1;card.append(title,el("p",notice.body),el("p",`${notice.read?"Gelesen":"Ungelesen"} · ${relativeTime(notice.at)}`));
      if (!notice.read) { const mark=button("Als gelesen markieren",()=>{notices=notices.map((n)=>n.id===notice.id?{...n,read:true}:n);writeNotices(storage,notices);renderNotices("Benachrichtigung als gelesen markiert.");Array.from(noticeRoot.querySelectorAll("article[data-notice-id]")).find((item)=>item.dataset.noticeId===notice.id)?.querySelector("h3")?.focus();});mark.setAttribute("aria-label",`Benachrichtigung „${notice.title}“ als gelesen markieren`);card.append(mark); }
      const remove=button("Löschen",()=>{notices=notices.filter((n)=>n.id!==notice.id);writeNotices(storage,notices);renderNotices("Benachrichtigung gelöscht.");const next=noticeRoot.querySelector("[data-notice-id] h3")??noticeRoot.querySelector("select")??noticeRoot.querySelector("h2");next?.focus();});remove.setAttribute("aria-label",`Benachrichtigung „${notice.title}“ löschen`);card.append(remove);noticeRoot.append(card);
    }
    noticeRoot.append(status);
  }
  doc.addEventListener("karo-preferences-changed", ({ detail }) => {
    if (settings.sound === detail.sound) return;
    settings.sound = detail.sound;
    renderSettings();
  });
  doc.addEventListener("karo-auth-state", ({ detail }) => {
    ++inboxVersion;
    serverNotices = [];
    serverState = detail ? "loading" : "signed-out";
    renderNotices();
    if (detail) void loadServerNotices();
  });
  doc.defaultView.addEventListener("hashchange", () => {
    if (doc.defaultView.location.hash === "#settings" && serverState !== "loading") void loadServerNotices();
  });
  renderSettings();renderNotices();apply();loadServerNotices();
}
