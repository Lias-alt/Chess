import { classifyMoveSound, playChessSound } from "./chess-audio.mjs";
import { INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { KaroBoard } from "./karo-board.mjs";
import { StandardGame } from "./chess-rules.mjs";
import { openings, searchOpenings } from "./openings-content.mjs";
import { readOpeningData, saveOpeningData, makeCollection, addRepertoireLine, findAcceptedMoves } from "./openings-data.mjs";
import { AnalysisTree } from "./analysis-tree.mjs";
import { importPgn, exportPgn } from "./analysis-pgn.mjs";
import { queueAnalysisPgn } from "./profile-history.mjs";
import { STUDIO_MEDIA } from "./path-visuals.mjs";

export function initOpenings(doc=document, storage=window.localStorage) {
 const root=doc.querySelector("#opening-module"); if(!root||root.dataset.ready)return; root.dataset.ready="true";
 let data=readOpeningData(storage), board=null, tab="library", selected=null, game=new StandardGame(), history=[], cursor=0, message="", training=null, hint=0, search="", family="", repertoireSearch="";
 const el=(tag,text="",cls="")=>{const n=doc.createElement(tag);n.textContent=text;n.className=cls;return n;};
 const btn=(text,fn,primary=false)=>{const n=el("button",text,`button ${primary?"button-primary":"button-secondary"}`);n.type="button";n.addEventListener("click",fn);return n;};
 const persist=()=>{if(!saveOpeningData(storage,data))message="Lokales Speichern ist nicht verfügbar.";};
 const resetBoard=()=>{if(board){board.destroy();board=null;}};
 const shell=()=>{
  resetBoard();
  root.replaceChildren();
  const nav=el("nav","","opening-tabs");
  nav.setAttribute("aria-label","Eröffnungsbereich");
  for(const [id,label] of [["library","Bibliothek"],["explorer","Explorer"],["repertoire","Repertoire"],["training","Training"]]) {
   const control=btn(label,()=>{tab=id;message="";render();root.querySelector('[aria-current="page"]')?.focus();});
   if(tab===id)control.setAttribute("aria-current","page");
   nav.append(control);
  }
  const back=btn("‹ Lernen",()=>{});
  back.className="opening-back-link";
  back.dataset.backToCourses="true";
  const hero=el("header","","karo-studio-hero karo-page-hero karo-openings-hero");
  const heroImg=doc.createElement("img");
  heroImg.src=STUDIO_MEDIA.openingsHero;
  heroImg.alt="";
  heroImg.loading="eager";
  heroImg.decoding="async";
  heroImg.className="karo-studio-hero-img";
  heroImg.style.objectPosition="72% 62%";
  heroImg.setAttribute("referrerpolicy","no-referrer");
  heroImg.onerror=()=>heroImg.remove();
  const scrim=el("div","","karo-studio-hero-scrim");
  scrim.setAttribute("aria-hidden","true");
  const body=el("div","","karo-studio-hero-body");
  const copy=el("div","","karo-studio-hero-copy");
  copy.append(
   el("p","Eröffnungsstudio · Bibliothek & Repertoire","karo-studio-eyebrow"),
   el("h2","Eröffnungen mit Ideen","karo-studio-hero-title"),
   el("p","Varianten nachschlagen, im eigenen Repertoire sammeln und direkt am Brett trainieren.","karo-studio-hero-lead")
  );
  body.append(copy);
  hero.append(heroImg,scrim,body);
  root.append(back,hero,nav);
  if(message) {
   const status=el("p",message,"status-message");
   status.setAttribute("role","status");
   root.append(status);
  }
 };
 const playMoveSound = san => playChessSound(classifyMoveSound({ san }), { win: doc.defaultView });
 const moveTo=(san)=>{const m=game.move(san);if(!m)return false;if(cursor<history.length)history=history.slice(0,cursor);history.push(m.san);cursor++;return true;};
 const advanceOpponent=(line,side)=>{const expected=side==="white"?"w":"b";while(game.turn()!==expected&&line.moves[training?.index]&&training.index<line.moves.length){const m=game.move(line.moves[training.index]);if(!m)break;history.push(m.san);cursor++;training.index++;}};
 const loadLine=(line)=>{try{training=null;game=new StandardGame(line.fen);history=[];cursor=0;for(const san of line.moves)if(!moveTo(san))throw Error();selected=line;tab="explorer";message="";render();root.querySelector(".opening-explorer-header h2")?.focus({preventScroll:true});}catch{message="Diese Variante enthält einen ungültigen Zug.";render();}};
 function boardPanel(container, opts={}) {
  const wrap=el("section","","opening-board-panel"), boardNode=el("div","","chessboard");boardNode.setAttribute("aria-label","Interaktives Eröffnungsbrett");
  const actions=el("div","","opening-actions");actions.append(btn("Zurück",()=>{if(cursor){cursor--;game=new StandardGame(game.initialFen);for(let i=0;i<cursor;i++)game.move(history[i]);render();}}),btn("Vor",()=>{if(cursor<history.length){const played = game.move(history[cursor]); if (played) playMoveSound(played.san); cursor++;render();}}),btn("Zurücksetzen",()=>{game=new StandardGame(selected?.fen||undefined);history=[];cursor=0;render();}));
  const stage=el("div","","opening-board-stage");
  stage.append(boardNode,actions);
  const notation=el("div","","opening-notation");
  const moves=el("ol","","opening-moves");
  for(let i=0;i<history.length;i+=2){
   const row=el("li");
   for(let j=i;j<Math.min(i+2,history.length);j++){
    const ply=j+1;
    const jump=btn(history[j],()=>{
     const position=new StandardGame(game.initialFen);
     for(const san of history.slice(0,ply))position.move(san);
     game=position;cursor=ply;render();
    });
    if(cursor===ply)jump.setAttribute("aria-current","step");
    jump.disabled=Boolean(opts.onMove);
    row.append(jump);
   }
   moves.append(row);
  }
  notation.append(el("h3","Zugfolge"),history.length ? moves : el("p","Noch keine Züge.","muted"));
  const transfer=el("details","","opening-transfer");
  transfer.append(el("summary","FEN und PGN"),el("code",game.fen(),"opening-fen"));
  notation.append(transfer);
  wrap.append(stage,notation);
  const gameNow=game;
  try { board=new KaroBoard(boardNode,{position:game.fen(),style:{animationDuration:0}}); board.enableMoveInput(ev=>{if(ev.type===INPUT_EVENT_TYPE.moveInputStarted)return gameNow.moves(ev.squareFrom).length>0;if(ev.type===INPUT_EVENT_TYPE.validateMoveInput){const m=gameNow.moves(ev.squareFrom).find(x=>x.to===ev.squareTo&&(!x.promotion||x.promotion==="q"));if(m)queueMicrotask(()=>{if(opts.onMove)opts.onMove(m.san);else if (moveTo(m.san)) {playMoveSound(m.san);render();}});return false;}return true;});}catch{wrap.append(el("p","Brett nicht verfügbar; verwende die Fortsetzungsbuttons.","muted"));}
  const importField=doc.createElement("input");importField.placeholder="FEN einsetzen";importField.setAttribute("aria-label","FEN importieren");const fenButton=btn("FEN laden",()=>{try{game=new StandardGame(importField.value);history=[];cursor=0;selected={fen:game.fen(),moves:[]};message="";}catch{message="Ungültige FEN-Stellung.";}render();});transfer.append(importField,fenButton);
  const tree=new AnalysisTree(selected?.fen||undefined);for(const san of history.slice(0,cursor))tree.move(san);tree.headers={...tree.headers,Event:"Lokaler Opening Explorer",Opening:selected?.name||""};const pgn=el("textarea");pgn.setAttribute("aria-label","PGN Import oder Export");pgn.value=exportPgn(tree);const pgnActions=el("div","","opening-actions");pgnActions.append(btn("PGN importieren",()=>{try{const imported=importPgn(pgn.value)[0];game=new StandardGame(imported.nodes.get(0).fen);selected={fen:game.fen(),name:imported.headers.Opening || "Importierte Partie"};history=[];cursor=0;let node=imported.nodes.get(0);while(node.children.length){node=imported.nodes.get(node.children[0]);moveTo(node.san);}message="PGN importiert.";}catch(e){message=`PGN konnte nicht importiert werden: ${e.message}`;}render();}),btn("In Analyse öffnen",()=>{try{queueAnalysisPgn(pgn.value);window.location.hash="#analysis";}catch{message="Übergabe nicht verfügbar.";render();}}));transfer.append(pgn,pgnActions);container.append(wrap);
 }
 function library(){
  shell();
  const toolbar=el("div","","opening-filters");
  const input=el("input");
  input.type="search";
  input.placeholder="Name oder ECO-Code";
  input.setAttribute("aria-label","Eröffnungen suchen");
  input.value=search;
  const familySelect=el("select");
  familySelect.setAttribute("aria-label","Eröffnungsfamilie");
  for (const name of ["", ...new Set(openings.map(opening=>opening.family))]) {
   familySelect.append(Object.assign(el("option",name || "Alle Familien"),{value:name}));
  }
  familySelect.value=family;
  const count=el("span","","opening-count");
  count.setAttribute("role","status");
  toolbar.append(input,familySelect,count);
  const grid=el("div","","opening-library-grid");
  root.append(toolbar,grid);
  function paintResults(){
   const results=searchOpenings(search,{family});
   count.textContent=`${results.length} ${results.length===1?"Eröffnung":"Eröffnungen"}`;
   grid.replaceChildren();
   if(!results.length)grid.append(el("p","Keine passenden Eröffnungen.","muted"));
   for(const opening of results){
    const card=el("article","","route-card opening-library-card");
    const header=el("div","","opening-card-header");
    header.append(el("span",opening.eco,"opening-eco"),el("span",opening.family,"muted"));
    const copy=el("div","","opening-card-copy");
    copy.append(header,el("h2",opening.name),el("p",opening.description,"muted"));
    const preview=el("div","","opening-mini-board");
    preview.setAttribute("aria-hidden","true");
    const position=new StandardGame();
    for(const san of opening.lines[0].moves)position.move(san);
    const glyphs={k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"};
    for(let rank=8;rank>=1;rank--){
     for(const [column,file] of [..."abcdefgh"].entries()){
      const piece=position.piece(file+rank);
      const square=el("span",piece ? glyphs[piece.type]+"\uFE0E" : "",(rank+column)%2 ? "square-dark" : "square-light");
      if(piece)square.classList.add("piece-"+piece.color);
      preview.append(square);
     }
    }
    const choices=el("div","","opening-card-lines");
    for(const line of opening.lines){
     const choice=btn(line.name+" →",()=>openExample(opening,line));
     choice.setAttribute("aria-label",`Explorer: ${line.name}`);
     choices.append(choice);
    }
    card.append(copy,preview,choices);
    grid.append(card);
   }
  }
  input.oninput=()=>{search=input.value;paintResults();};
  familySelect.onchange=()=>{family=familySelect.value;paintResults();};
  paintResults();
 }

 function openExample(opening,line){
  loadLine({id:opening.id,name:opening.name,fen:new StandardGame().fen(),moves:line.moves,comment:opening.plans,family:opening.family});
 }

 function explorer(){
  shell();
  const controls=el("header","","opening-explorer-header");
  const title=el("h2",selected?.name || "Explorer");
  title.tabIndex=-1;
  const variants=el("select");
  variants.setAttribute("aria-label","Beispielvariante laden");
  variants.append(el("option","Beispielvariante wählen"));
  const lines=openings.flatMap(opening=>opening.lines.map(line=>({opening,line})));
  lines.forEach(({opening,line},index)=>variants.append(Object.assign(el("option",`${opening.name} · ${line.name}`),{value:String(index)})));
  variants.onchange=()=>{
   const choice=lines[Number(variants.value)];
   if(choice)openExample(choice.opening,choice.line);
  };
  controls.append(title,variants);
  root.append(controls);
  if(selected?.comment)root.append(el("p",selected.comment,"muted"));
  boardPanel(root);
 }
 function repertoire(){
  shell();root.append(el("h2","Mein Eröffnungsrepertoire"),el("p","Sammlungen, Varianten und Kommentare bleiben lokal in diesem Browser.","muted"));
  const name=doc.createElement("input");name.placeholder="Name der Sammlung";name.setAttribute("aria-label","Sammlungsname");const side=doc.createElement("select");for(const [v,t] of [["white","Weiß"],["black","Schwarz"]]){const op=el("option",t);op.value=v;side.append(op);}root.append(name,side,btn("Sammlung erstellen",()=>{if(!name.value.trim()){message="Bitte einen Sammlungsnamen eingeben.";render();return;}data.collections.push(makeCollection(name.value,side.value));persist();message="Sammlung erstellt.";render();},true));
  const query=doc.createElement("input");query.type="search";query.placeholder="Repertoire suchen (Name, Familie, Zug)";query.setAttribute("aria-label","Repertoire durchsuchen");query.value=repertoireSearch;const apply=btn("Suchen",()=>{repertoireSearch=query.value.trim();render();});query.onkeydown=e=>{if(e.key==="Enter")apply.click();};root.append(query,apply);
  for(const c of data.collections){const card=el("article","","route-card learning-card");card.append(el("h3",c.name),el("p",`${c.side==="white"?"Weiß":"Schwarz"} · ${c.lines.length} Varianten`));const title=doc.createElement("input");title.placeholder="Variantenname";const comment=doc.createElement("input");comment.placeholder="Kommentar / Lernhinweis";card.append(title,comment,btn("Aktuelle Stellung als Variante speichern",()=>{const line={name:title.value||selected?.name||"Eigene Variante",side:c.side,family:selected?.family||"Eigene",fen:game.initialFen,moves:history.slice(0,cursor),comment:comment.value};if(addRepertoireLine(c,line)){persist();message="Variante gespeichert.";}else message="Variante ungültig.";render();}));
   const exportButton=btn("PGN exportieren",()=>{const dumps=c.lines.map(l=>{const tree=new AnalysisTree(l.fen);tree.headers={Event:c.name,Opening:l.name};for(const m of l.moves)tree.move(m);tree.current.comment=l.comment;return exportPgn(tree);});const area=el("textarea");area.value=dumps.join("\n\n");area.setAttribute("aria-label","Exportiertes PGN");card.append(area);});
   const importButton=btn("PGN importieren",()=>{const area=card.querySelector("textarea");try{const imported=importPgn(area?.value||"");let count=0;for(const tree of imported){const leaves=[...tree.nodes.values()].filter(node=>node.children.length===0&&node.parent!==null);for(const leaf of leaves){const path=tree.path(leaf.id);c.lines.push({id:crypto.randomUUID(),name:`${tree.headers.Opening||tree.headers.Event||"PGN-Import"}${leaves.length>1?` · Variante ${count+1}`:""}`,side:c.side,family:"Import",fen:tree.nodes.get(0).fen,moves:path.map(node=>node.san),comment:path.at(-1)?.comment||""});count++;}}persist();message=`${count} PGN-Variante(n) importiert.`;}catch(e){message=`PGN-Import fehlgeschlagen: ${e.message}`;}render();});
   card.append(exportButton,importButton,btn("Sammlung löschen",()=>{data.collections=data.collections.filter(x=>x.id!==c.id);persist();render();}));
   const sorted=[...c.lines].sort((a,b)=>a.family.localeCompare(b.family,"de")||a.name.localeCompare(b.name,"de"));for(const l of sorted){if(repertoireSearch&&!`${c.name} ${l.name} ${l.family} ${l.comment} ${l.moves.join(" ")}`.toLocaleLowerCase("de-DE").includes(repertoireSearch.toLocaleLowerCase("de-DE")))continue;const row=el("div","","opening-line");const editName=doc.createElement("input");editName.value=l.name;editName.setAttribute("aria-label",`Variantenname ${l.name}`);const editComment=doc.createElement("input");editComment.value=l.comment;editComment.setAttribute("aria-label",`Kommentar ${l.name}`);row.append(el("span",`${l.family} · ${l.moves.join(" ")}`),editName,editComment,btn("Laden",()=>loadLine(l)),btn("Änderungen speichern",()=>{const edited={...l,name:editName.value,comment:editComment.value};const check=makeCollection("valid");if(addRepertoireLine(check,edited)){Object.assign(l,check.lines[0]);persist();message="Variante aktualisiert.";}else message="Die Variante ist ungültig.";render();}),btn("Löschen",()=>{c.lines=c.lines.filter(x=>x.id!==l.id);persist();render();}));card.append(row);}root.append(card);
  }
 }
  function trainingView(){shell();root.append(el("h2","Eröffnungen trainieren"),el("p","Du spielst die Züge deiner Repertoirefarbe; gegnerische Züge der gespeicherten Linie werden automatisch abgespielt. Mehrere Varianten derselben Stellung gelten als akzeptierte Antworten.","muted"));const all=data.collections.flatMap(c=>c.lines.map(l=>({...l,collection:c})));if(!all.length){root.append(el("p","Lege zuerst im Repertoire eine Variante an.","muted"));return;}if(!training){for(const c of data.collections.filter(c=>c.lines.length))root.append(btn(`${c.name} starten (${c.lines.length})`,()=>{training={collectionId:c.id,line:c.lines[0],index:0};game=new StandardGame(training.line.fen);history=[];cursor=0;hint=0;advanceOpponent(training.line,c.side);render();}));return;}
  const c=data.collections.find(x=>x.id===training.collectionId), lines=c?.lines||[], line=training.line;root.append(el("p",`${c?.name} · Zug ${training.index+1} · ${data.stats.correct} richtig / ${data.stats.incorrect} falsch`,"eyebrow"));const accepted=findAcceptedMoves(lines,training.index,game.fen());if(training.index>=line.moves.length){boardPanel(root);root.append(el("p","Variante abgeschlossen.","status-message"),btn("Erneut trainieren",()=>{training.index=0;game=new StandardGame(line.fen);history=[];cursor=0;render();}),btn("Zur Auswahl",()=>{training=null;render();}));return;}
  const submit=(san)=>{if(accepted.includes(san)){game.move(san);playMoveSound(san);history.push(san);cursor++;data.stats.correct++;training.index++;advanceOpponent(line,c.side);hint=0;message="Richtig. Gute Fortsetzung.";}else{data.stats.incorrect++;data.review.push(line.id);message=`Dieser Zug gehört nicht zu den gespeicherten Lösungen. Hinweis: ${line.comment||"Beachte Entwicklung und Stellungsidee der Variante."}`;}persist();render();};
  boardPanel(root,{onMove:submit});
  const selector=doc.createElement("select");selector.setAttribute("aria-label","Trainingszug auswählen");selector.append(Object.assign(el("option","Zug wählen"),{value:""}));for(const m of game.moves())selector.append(Object.assign(el("option",m.san),{value:m.san}));selector.onchange=()=>{if(selector.value)submit(selector.value);};root.append(selector,btn("Hinweis",()=>{hint=Math.min(hint+1,2);message=hint===1?`Gesuchte Figur: ${line.moves[training.index]?.[0]||"?"}.`: `Zugfolge beginnt mit ${line.moves.slice(0,training.index+1).join(" ")}`;render();}),btn("Lösung zeigen",()=>{message=`Beispiellösung: ${line.moves.slice(training.index).join(" ")}`;render();}),btn("Wiederholen",()=>{training.index=0;game=new StandardGame(line.fen);history=[];cursor=0;advanceOpponent(line,c.side);message="";render();}));}
 function render(){if(tab==="library")library();else if(tab==="explorer")explorer();else if(tab==="repertoire")repertoire();else trainingView();}
 render();
}
