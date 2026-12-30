import test from "node:test";
import assert from "node:assert/strict";
import { bindAudioUnlock, playChessSound, classifyMoveSound, onlineCue, resultSound, soundVolume } from "../../src/chess-audio.mjs";
import { defaults, readSettings, writeSettings, resetSetting } from "../../src/preferences.mjs";

function harness(settings = defaults) {
  const handlers = {}, gains = [], starts = [];
  let ctx;
  const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ connect() {}, disconnect() { this.disconnected = true; }, frequency:param(), Q:param(), gain:param(),
    start(t) { starts.push(t); }, stop() {} });
  class AudioContext {
    constructor() { ctx = this; }
    currentTime = 0;
    state = "running";
    sampleRate = 44100;
    createGain() { const gain = node(); gains.push(gain); return gain; }
    createOscillator = node;
    createBufferSource = node;
    createBiquadFilter = node;
    createBuffer(_, length) { return { getChannelData: () => new Float32Array(length) }; }
  }
  const win = { AudioContext, localStorage: { getItem: () => JSON.stringify(settings) }, addEventListener() {} };
  const doc = { defaultView: win, addEventListener(type, cb) { (handlers[type] ??= []).push(cb); } };
  const fire = (type, event) => handlers[type].forEach(fn => fn(event));
  bindAudioUnlock(doc); bindAudioUnlock(doc);
  return { win, fire, gains, starts, play: (kind, options) => playChessSound(kind, { win, ...options }),
    unlock: () => fire("pointerdown", { isTrusted: true }), context: () => ctx };
}

test("no autoplay, no sound while disabled, graceful without AudioContext", () => {
  const h = harness();
  assert.equal(h.play("move"), false);
  h.fire("keydown", { isTrusted:false });
  assert.equal(h.context(), undefined);
  h.win.AudioContext = undefined;
  h.unlock();
  assert.equal(h.play("solved"), false);
  const muted = harness({ sound:false });
  muted.unlock();
  assert.equal(muted.context(), undefined);
  assert.equal(muted.play("notification"), false);
});

test("game/UI volumes persist, clamp invalid data, reset separately and mute immediately", () => {
  let data;
  const storage = { getItem: () => data, setItem: (_, value) => { data = value; } };
  writeSettings(storage, { sound:false, gameVolume:42, uiVolume:0 });
  assert.equal(readSettings(storage).sound, false);
  assert.equal(readSettings(storage).gameVolume,42);
  resetSetting(storage,readSettings(storage),"gameVolume");
  assert.equal(readSettings(storage).gameVolume,defaults.gameVolume);
  assert.equal(readSettings(storage).uiVolume,0);
  writeSettings(storage, { sound:"no", gameVolume:-1, uiVolume:101 });
  assert.deepEqual(readSettings(storage), defaults);
  const h = harness({ gameVolume:33, uiVolume:0 });
  h.unlock();
  assert.equal(soundVolume(h.win),0.33);
  assert.equal(h.play("button"),false);
  assert.equal(h.play("move"),true);
  assert.equal(h.gains[0].gain.value,0.33);
  assert.equal(h.play("move"),false);
  h.fire("karo-preferences-changed", { detail:{...defaults, sound:false} });
  assert.equal(h.gains[0].disconnected,true);
  assert.equal(h.play("win"),false);
  assert.equal(h.play("menuOpen"),false);
});

test("all game, navigation and training cues synthesize and rapid duplicates are suppressed", () => {
  const h = harness();
  h.unlock();
  for (const kind of ["move","capture","castle","check","promote","invalid","gameStart","lowTime",
    "timeout-win","timeout-loss","timeout-gameDraw","checkmate-win","checkmate-loss","win","loss","gameDraw",
    "connected","correct","wrong","hint","solved","taskComplete","progress","taskStart","button","menuOpen",
    "menuClose","notification","confirm","error"]) {
    h.context().currentTime += 2;
    const before = h.starts.length;
    assert.ok(h.play(kind),kind);
    assert.ok(h.starts.length > before,kind);
    assert.equal(h.play(kind),false);
  }
  const count = h.starts.length;
  assert.ok(h.play("move",{opponentTurn:true}));
  assert.equal(h.starts.length - count,3);
  assert.equal(h.play("button"),false);
  assert.equal(h.play("capture",{enabled:false}),false);
});

test("online events distinguish sync, connection changes, moves, mate and flag fall", () => {
  const base = { gameId:"a", moves:[], turn:"w", sequence:0, yourColor:"w", connected:{b:false} };
  assert.equal(onlineCue(null,base),"gameStart");
  assert.equal(onlineCue(base,base),null);
  const back = {...base, connected:{b:true}};
  assert.equal(onlineCue(base,back),"connected");
  assert.equal(onlineCue(back,back),null);
  const moved = {...back,moves:["e4"],sequence:1,turn:"b"};
  assert.equal(onlineCue(back,moved),"board");
  assert.equal(onlineCue(moved,base),null);
  const ended = {...moved,sequence:2,result:{reason:"checkmate",winner:"b"}};
  assert.equal(onlineCue(moved,ended),"checkmate-loss");
  assert.equal(onlineCue(ended,ended),null);
  assert.equal(resultSound(ended.result,"b"),"checkmate-win");
  assert.equal(resultSound({reason:"timeout",winner:"b"},"b"),"timeout-win");
  assert.equal(resultSound({reason:"timeout",winner:null},"w"),"timeout-gameDraw");
  assert.equal(resultSound({reason:"agreement",winner:null},"w"),"gameDraw");
  assert.equal(resultSound({reason:"resignation",winner:"w"},"w"),"win");
});

test("SAN from live room and analysis maps to the right effect", () => {
  for (const [san, kind] of Object.entries({e4:"move", "Nxe5":"capture", "O-O-O":"castle",
    "e8=N":"promote", "Qa4+":"check", "Qg7#":"checkmate-gameEnd"})) {
    assert.equal(classifyMoveSound({ san }), kind);
  }
});

test("accepted training moves place the wooden piece before the feedback", () => {
  const audio = harness();
  audio.unlock();
  assert.equal(audio.play("correct", { piecePlaced: true }), true);
  assert.equal(audio.starts.length, 4);
  assert.equal(audio.starts[0], audio.starts[1], "the impact and wood resonance start together");
  assert.ok(audio.starts[2] > audio.starts[1], "feedback follows the placement");
});
