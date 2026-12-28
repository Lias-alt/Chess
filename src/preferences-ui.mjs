import { defaults, categories, readSettings, writeSettings, resetSetting, readNotices, writeNotices, relativeTime } from "./preferences.mjs";
import { createBackup, parseBackup, restoreBackup } from "./local-backup.mjs";

export function initPreferences(doc, storage) {
  const root = doc.querySelector("#settings-module"), noticeRoot = doc.querySelector("#notifications-module");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";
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
  const save = () => { if (!writeSettings(storage, settings)) state.textContent = "Speichern fehlgeschlagen. Browser-Speicher nicht verfügbar."; else { state.textContent = "Einstellungen gespeichert."; apply(); } };
  const state = el("p"); state.setAttribute("role", "status"); state.setAttribute("aria-live", "polite");
  function renderSettings() {
    root.replaceChildren(el("h2", "Lokale Einstellungen"), el("p", "Diese Einstellungen werden nur in diesem Browser gespeichert. Datenschutzoptionen werden erst mit Kontosynchronisierung wirksam.", "muted"));
    const display = el("section", "", "route-card analysis-panel"); display.append(el("h3", "Darstellung"));
    const scale = select([[100,"100%"],[110,"110%"],[125,"125%"],[150,"150%"],[200,"200%"]].map(([n,s]) => [String(n),s]), String(settings.fontScale));
    scale.setAttribute("aria-label", "Schriftgröße"); scale.onchange = () => { settings.fontScale = Number(scale.value); save(); };
    const contrast = select([["normal","Normal"],["high","Hoch" ]], settings.contrast); contrast.setAttribute("aria-label", "Kontrast"); contrast.onchange = () => { settings.contrast = contrast.value; save(); };
    display.append(field("Schriftgröße", scale), field("Kontrast", contrast)); root.append(display);
    const board = el("section", "", "route-card analysis-panel"); board.append(el("h3", "Brett und Bedienung"));
    for (const [key,label] of [["boardCoordinates","Brettkoordinaten"],["autoRotate","Brett nach jedem Zug drehen"],["sound","Zugton"]]) {
      const checkbox = doc.createElement("input"); checkbox.type="checkbox"; checkbox.checked=settings[key]; checkbox.onchange=()=>{settings[key]=checkbox.checked;save();};
      board.append(field(label, checkbox));
    }
    const liveBadges = select([["bots","Nur gegen Bots (Standard)"],["always","Gegen Bots und Freunde"],["off","Aus (nur nach der Partie)"]], settings.liveMoveBadges ?? "bots");
    liveBadges.setAttribute("aria-label", "Live-Zugbewertungen");
    liveBadges.onchange = () => { settings.liveMoveBadges = liveBadges.value; save(); };
    board.append(field("Live-Zugbewertungen", liveBadges), el("p", "Zeigt Abzeichen wie Brillant, Gut, Verpasst oder Patzer direkt während der Partie. Gegen Freunde erfolgt keine Voraus-Empfehlung für den nächsten Zug.", "small muted"));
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
      field("Karo-Coach-Stimme", coachVoice),
      field("Coach liest Kommentare automatisch vor", autoSpeak),
      el("p", "Nutzt Googles kostenlose Gemini-Sprachausgabe über den Server. Ist kein API-Schlüssel hinterlegt, springt automatisch die beste deutsche Browser-Stimme ein.", "small muted"),
    );
    root.append(board);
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
    const settingLabels = { fontScale: "Schriftgröße", contrast: "Kontrast", reducedMotion: "Bewegung reduzieren", sound: "Zugton", boardCoordinates: "Brettkoordinaten", autoRotate: "Brett drehen", liveMoveBadges: "Live-Zugbewertungen", coachVoice: "Karo-Coach-Stimme", coachAutoSpeak: "Coach automatisch vorlesen", visibility: "Sichtbarkeit", presence: "Anwesenheit", notifications: "Benachrichtigungen" };
    const key=select(Object.keys(defaults).map((k)=>[k, settingLabels[k] ?? k]),"fontScale");
    reset.append(field("Einstellung auswählen",key),button("Auswahl zurücksetzen",()=>{settings=resetSetting(storage,settings,key.value);save();renderSettings();}),button("Alle lokalen Einstellungen zurücksetzen",()=>{settings=JSON.parse(JSON.stringify(defaults));save();renderSettings();}));root.append(reset);
  }
  let serverNotices = [], serverState = "loading";
  async function loadServerNotices() {
    try { const response=await fetch("/api/v1/notifications",{credentials:"same-origin"}); if(response.status===401){serverState="signed-out";serverNotices=[];}else if(!response.ok)throw new Error();else{const payload=await response.json();serverNotices=Array.isArray(payload.notifications)?payload.notifications:[];serverState="ready";} }
    catch { serverState="error";serverNotices=[]; }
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
  renderSettings();renderNotices();apply();loadServerNotices();
}
