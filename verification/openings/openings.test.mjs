import test from "node:test";
import assert from "node:assert/strict";
import { openings, searchOpenings } from "../../src/openings-content.mjs";
import { addRepertoireLine, findAcceptedMoves, makeCollection, normalizeOpeningData, readOpeningData, saveOpeningData } from "../../src/openings-data.mjs";
import { StandardGame } from "../../src/chess-rules.mjs";
import { AnalysisTree } from "../../src/analysis-tree.mjs";
import { importPgn, exportPgn } from "../../src/analysis-pgn.mjs";

test("curated opening catalogue has unique ECO records and every example line is legal",()=>{
 assert.equal(openings.length,8);assert.equal(new Set(openings.map(x=>x.id)).size,openings.length);
 for(const opening of openings){assert.match(opening.eco,/^[A-E][0-9]{2}$/);for(const line of opening.lines){const game=new StandardGame();for(const move of line.moves)assert.ok(game.move(move),`${opening.name}: ${move}`);}}
});
test("search matches name and ECO and supports category filters",()=>{
 assert.equal(searchOpenings("Sizilianisch")[0].name,"Sizilianische Verteidigung");assert.equal(searchOpenings("D06")[0].id,"queens-gambit");assert.ok(searchOpenings("",{family:"Geschlossenes Spiel"}).length>=2);
});
test("repertoire validates saved lines, round trips locally, and drops damaged data",()=>{
 const values=new Map(),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
 const data={collections:[],stats:{correct:2,incorrect:1},review:[]},collection=makeCollection("Weiß", "white", "w");data.collections.push(collection);
 assert.equal(addRepertoireLine(collection,{id:"line",name:"Italienisch",fen:new StandardGame().fen(),moves:["e4","e5","Nf3"]}),true);
 assert.equal(addRepertoireLine(collection,{name:"kaputt",moves:["e4","Nf6","Qh9"]}),false);
 assert.equal(saveOpeningData(storage,data),true);assert.equal(readOpeningData(storage).collections[0].lines.length,1);
 values.set("karo.openings.v1","{");assert.deepEqual(readOpeningData(storage).collections,[]);
 assert.equal(normalizeOpeningData({collections:[{id:"bad",lines:[{fen:"invalid",moves:[]}]}]}).collections[0].lines.length,0);
});
test("multiple saved lines are accepted as alternatives only at their shared position",()=>{
 const lines=[{fen:new StandardGame().fen(),moves:["e4","e5"]},{fen:new StandardGame().fen(),moves:["d4","d5"]}];
 assert.deepEqual(findAcceptedMoves(lines,0,new StandardGame().fen()).sort(),["d4","e4"]);
 const afterE4=new StandardGame();afterE4.move("e4");assert.deepEqual(findAcceptedMoves(lines,1,afterE4.fen()),["e5"]);
});
test("FEN and PGN import/export preserve legal opening moves",()=>{
 const tree=new AnalysisTree();for(const move of ["e4","e5","Nf3","Nc6"])assert.ok(tree.move(move));
 const pgn=exportPgn(tree), imported=importPgn(pgn)[0];assert.equal(imported.nodes.size,5);
 const game=new StandardGame(imported.nodes.get(0).fen);let node=imported.nodes.get(0),moves=[];while(node.children.length){node=imported.nodes.get(node.children[0]);moves.push(node.san);assert.ok(game.move(node.san));}
 assert.deepEqual(moves,["e4","e5","Nf3","Nc6"]);
});
