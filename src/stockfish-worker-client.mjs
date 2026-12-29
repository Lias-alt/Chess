import {
  buildStockfishStrengthConfig,
  parseBestMoveLine,
  parseMultiPvInfoLine,
  pickStockfishCandidate,
} from "./stockfish-config.mjs";

const DEFAULT_WORKER_URL = "/vendor/stockfish/stockfish-19-lite-single.js";

/**
 * Single-threaded Stockfish 19 Lite WASM Web Worker client.
 * Requires zero COOP/COEP headers and runs safely inside previews & iframes.
 * Automatically degrades cleanly if Worker/WASM cannot initialize.
 */
export class StockfishBotClient {
  constructor({ workerUrl = DEFAULT_WORKER_URL } = {}) {
    this.workerUrl = workerUrl;
    this.worker = null;
    this.readyPromise = null;
    this.failed = false;
    this.disposed = false;
    this.listeners = new Set();
    this.queue = Promise.resolve();
  }

  _send(cmd) {
    this.worker?.postMessage(cmd);
  }

  _waitFor(predicate, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        this.listeners.delete(onLine);
        reject(new Error("stockfish_timeout"));
      }, timeoutMs);
      const onLine = (line) => {
        if (done) return;
        const result = predicate(line);
        if (result !== undefined) {
          done = true;
          clearTimeout(timer);
          this.listeners.delete(onLine);
          resolve(result);
        }
      };
      this.listeners.add(onLine);
    });
  }

  ensureReady() {
    if (this.disposed || this.failed) return Promise.reject(new Error("stockfish_unavailable"));
    if (this.readyPromise) return this.readyPromise;
    if (typeof Worker !== "function") {
      this.failed = true;
      return Promise.reject(new Error("worker_unavailable"));
    }

    this.readyPromise = new Promise((resolve, reject) => {
      let settled = false;
      let worker;
      try {
        worker = new Worker(this.workerUrl);
      } catch (err) {
        this.failed = true;
        reject(err);
        return;
      }
      this.worker = worker;

      const onError = (err) => {
        this.failed = true;
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error("stockfish_worker_error"));
        }
        for (const fn of this.listeners) fn("__KARO_WORKER_ERROR__");
        this.listeners.clear();
      };

      worker.onerror = onError;
      worker.onmessage = (event) => {
        const line = typeof event.data === "string" ? event.data : String(event.data ?? "");
        for (const fn of [...this.listeners]) fn(line);
      };

      this._waitFor((line) => {
        if (line === "__KARO_WORKER_ERROR__") throw new Error("stockfish_init_failed");
        if (line.trim() === "uciok") return true;
        return undefined;
      }, 12000)
        .then(() => {
          this._send("isready");
          return this._waitFor((line) => {
            if (line === "__KARO_WORKER_ERROR__") throw new Error("stockfish_ready_failed");
            if (line.trim() === "readyok") return true;
            return undefined;
          }, 12000);
        })
        .then(() => {
          settled = true;
          resolve(true);
        })
        .catch((err) => {
          this.failed = true;
          try { worker.terminate(); } catch { /* ignore */ }
          this.worker = null;
          if (!settled) {
            settled = true;
            reject(err);
          }
        });

      this._send("uci");
    });

    return this.readyPromise;
  }

  /**
   * Computes a strength-calibrated move from Stockfish 19 WASM for the given FEN.
   * Requests are serialized so overlapping calls cannot corrupt UCI state.
   */
  chooseMove(fen, level = 1200, random = Math.random) {
    const run = async () => {
      await this.ensureReady();
      const cfg = buildStockfishStrengthConfig(level);
      const multiPvMap = new Map();

      for (const opt of cfg.options) this._send(opt);
      this._send("isready");
      await this._waitFor((line) => {
        if (line === "__KARO_WORKER_ERROR__") return null;
        return line.trim() === "readyok" ? true : undefined;
      }, 4000);

      this._send(`position fen ${fen}`);
      const bestPromise = this._waitFor((line) => {
        if (line === "__KARO_WORKER_ERROR__") return null;
        const info = parseMultiPvInfoLine(line);
        if (info) multiPvMap.set(info.multipv, info);
        const best = parseBestMoveLine(line);
        if (best) return best;
        return undefined;
      }, cfg.timeoutMs);

      this._send(cfg.go);
      const best = await bestPromise;
      if (!best) return null;
      return pickStockfishCandidate(best, multiPvMap, cfg, random);
    };

    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }

  dispose() {
    this.disposed = true;
    this.listeners.clear();
    if (this.worker) {
      try { this._send("quit"); } catch { /* ignore */ }
      try { this.worker.terminate(); } catch { /* ignore */ }
      this.worker = null;
    }
    this.readyPromise = null;
  }
}
