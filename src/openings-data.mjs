import { StandardGame } from "./chess-rules.mjs";

export const OPENING_STORAGE_KEY = "karo.openings.v1";
const cleanText = (v, max=2000) => typeof v === "string" ? v.slice(0,max) : "";
const validLine = (line) => {
 if (!line || typeof line !== "object") return null;
 const fen=cleanText(line.fen,120); let game;
 try { game = new StandardGame(fen || undefined); } catch { return null; }
 const moves=Array.isArray(line.moves) ? line.moves.slice(0,200).map(x=>cleanText(x,20)) : [];
 for (const move of moves) if (!game.move(move)) return null;
 return {id:cleanText(line.id,80)||crypto.randomUUID(), name:cleanText(line.name,120)||"Eigene Variante", family:cleanText(line.family,80), side:line.side==="black"?"black":"white", fen:fen||new StandardGame().fen(), moves, comment:cleanText(line.comment)};
};
export function normalizeOpeningData(value) {
 if (!value || typeof value!=="object" || !Array.isArray(value.collections)) return {collections:[], stats:{correct:0,incorrect:0}, review:[]};
 const collections=value.collections.slice(0,100).filter(x=>x&&typeof x==="object").map(c=>({id:cleanText(c.id,80)||crypto.randomUUID(),name:cleanText(c.name,120)||"Mein Repertoire",side:c.side==="black"?"black":"white",lines:(Array.isArray(c.lines)?c.lines:[]).slice(0,500).map(validLine).filter(Boolean)}));
 const s=value.stats&&typeof value.stats==="object"?value.stats:{};
 return {collections,stats:{correct:Number.isSafeInteger(s.correct)&&s.correct>=0?s.correct:0,incorrect:Number.isSafeInteger(s.incorrect)&&s.incorrect>=0?s.incorrect:0},review:Array.isArray(value.review)?value.review.filter(x=>typeof x==="string").slice(0,500):[]};
}
export function readOpeningData(storage) { try { return normalizeOpeningData(JSON.parse(storage?.getItem(OPENING_STORAGE_KEY)||"null")); } catch { return normalizeOpeningData(null); } }
export function saveOpeningData(storage,data) { try { storage?.setItem(OPENING_STORAGE_KEY,JSON.stringify(normalizeOpeningData(data))); return Boolean(storage); } catch { return false; } }
export function makeCollection(name,side="white",id=crypto.randomUUID()) { return {id,name:cleanText(name,120)||"Mein Repertoire",side:side==="black"?"black":"white",lines:[]}; }
export function addRepertoireLine(collection,line) { const next=validLine(line); if(!next) return false; collection.lines.push(next); return true; }
export function findAcceptedMoves(lines, index, fen) {
 const accepted=new Set();
 for(const line of lines){ try {const game=new StandardGame(line.fen); let valid=true; for(let i=0;i<index;i++) if(!line.moves[i]||!game.move(line.moves[i])) {valid=false;break;} if(!valid||game.fen().split(" ").slice(0,4).join(" ")!==fen.split(" ").slice(0,4).join(" ")) continue; const move=line.moves[index]; if(move) accepted.add(move); }catch{} }
 return [...accepted];
}
