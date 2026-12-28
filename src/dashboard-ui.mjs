export function initDashboard(doc=document,storage=window.localStorage,fetcher=fetch){
 const root=doc.querySelector("#dashboard-data");if(!root)return;
 const el=(tag,text="",cls="")=>{const n=doc.createElement(tag);n.textContent=text;n.className=cls;return n;};
 const link=(text,href)=>{const a=el("a",text,"button button-secondary");a.href=href;return a;};
 const read=(key,fallback)=>{try{return JSON.parse(storage?.getItem(key)??"null")??fallback;}catch{return fallback;}};
 root.replaceChildren();const active=el("section","","panel"),matches=read("karo.local-matches.v1",{matches:[],active:null}),daily=read("karo.daily-chess.v1",[]);
 const running=(Array.isArray(matches.matches)?matches.matches:[]).filter(m=>m?.game&&!m.game.result).slice(-4).reverse();
 const recent=(Array.isArray(matches.matches)?matches.matches:[]).filter(m=>m?.game?.result).slice(-3).reverse();
 active.append(el("div","Laufende lokale Partien","panel-heading"));
 if(running.length)for(const m of running){const row=el("p",`${m.mode==="bot"?"Gegen Bot":m.mode==="daily"?"Daily Chess":"Lokal zu zweit"} · ${new Date(m.createdAt).toLocaleDateString()}`);row.append(" ",link("Fortsetzen","#play"));active.append(row);}else active.append(el("p","Keine laufenden lokalen Partien.","muted"));
 if(recent.length){active.append(el("h3","Zuletzt beendet"));for(const m of recent){const end=m.game.result;active.append(el("p",`${m.mode==="bot"?"Bot":m.mode==="daily"?"Daily Chess":"Lokal"} · ${end.reason=== "agreement"||end.reason==="stalemate"?"Remis":end.winner==="w"?"Weiß gewinnt":end.winner==="b"?"Schwarz gewinnt":"Beendet"} · ${new Date(m.endedAt||m.createdAt).toLocaleDateString()}`));}}
 active.append(link("Spielbereich öffnen","#play"));root.append(active);
 const learning=read("karo.learning.v1",{}),review=Array.isArray(learning.reviewQueue)?learning.reviewQueue.length:0,started=Array.isArray(learning.started)?learning.started.length:0;
 const puzzles=read("karo.puzzles.v1",{attempts:[]}),attempts=Array.isArray(puzzles.attempts)?puzzles.attempts:[],solved=new Set(attempts.filter(a=>a?.solved).map(a=>a.id)).size;
 const study=el("section","","panel");study.append(el("h2","Lernen und Rätsel"),el("p",`${started} begonnene Lektionen · ${review} Wiederholungsaufgaben · ${solved} gelöste Rätsel`,"muted"),link(review?`Wiederholungen öffnen (${review})`:"Kurse und Rätsel öffnen","#learn"));root.append(study);
 const repertoire=read("karo.openings.v1",{collections:[]}),collectionList=Array.isArray(repertoire.collections)?repertoire.collections:[],lineCount=collectionList.reduce((sum,c)=>sum+(Array.isArray(c.lines)?c.lines.length:0),0);
 const opening=el("section","","panel");opening.append(el("h2","Eröffnungsrepertoire"),el("p",`${collectionList.length} Sammlungen · ${lineCount} gespeicherte Varianten`,"muted"),link("Repertoire öffnen","#openings"));root.append(opening);
 const circle=el("section","","panel");circle.append(el("h2","Freunde"));const pending=el("p","Freundschaftsanfragen werden geprüft …","muted");circle.append(pending,link("Freundesbereich öffnen","#friends"));root.append(circle);
 try{fetcher("/api/v1/social",{credentials:"same-origin"}).then(async response=>{if(!response.ok){pending.textContent=response.status===401?"Melde dich an, um Serveranfragen zu sehen.":"Serveranfragen sind derzeit nicht verfügbar.";return;}const data=await response.json();pending.textContent=`${Array.isArray(data.incoming)?data.incoming.length:0} eingehende offene Serveranfragen.`;}).catch(()=>{pending.textContent="Serveranfragen sind derzeit nicht verfügbar.";});}catch{pending.textContent="Serveranfragen sind derzeit nicht verfügbar.";}
 if(Array.isArray(daily)&&daily.some(g=>!g?.result))active.append(el("p","Eine lokale Daily-Chess-Partie ist gespeichert und kann im Spielbereich fortgesetzt werden.","muted"));
}
