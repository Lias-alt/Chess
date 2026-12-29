/** Module Worker client. Providers can later replace the local search behind this contract. */
export class AnalysisEngine {
  constructor({ workerFactory = () => new Worker(new URL("./analysis-worker.mjs", import.meta.url), { type: "module" }) } = {}) {
    this.workerFactory = workerFactory;
    this.worker = null;
    this.pending = null;
    this.sequence = 0;
  }
  get available() { return typeof this.workerFactory === "function"; }
  analyze(fen, { depth = 3, timeMs = 1200, onProgress = () => {} } = {}) {
    this.stop();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      let worker;
      try { worker = this.workerFactory(); } catch (error) { reject(error); return; }
      this.worker = worker;
      this.pending = { id, resolve, reject, onProgress };
      worker.onmessage = ({ data }) => {
        if (!this.pending || data.id !== this.pending.id) return;
        if (data.type === "progress") { this.pending.onProgress(data); return; }
        this.pending = null; this.worker?.terminate(); this.worker = null;
        if (data.type === "result") resolve(data.result);
        else reject(new Error(data.error || "Engine-Analyse fehlgeschlagen."));
      };
      worker.onerror = (event) => {
        if (!this.pending || this.pending.id !== id) return;
        this.pending = null; this.worker?.terminate(); this.worker = null;
        reject(new Error(event.message || "Analyse-Worker fehlgeschlagen."));
      };
      worker.postMessage({ type: "analyze", id, fen, depth, timeMs });
    });
  }
  stop() {
    if (this.pending) this.pending.reject(Object.assign(new Error("Analyse abgebrochen."), { name: "AbortError" }));
    this.pending = null;
    if (this.worker) { this.worker.terminate(); this.worker = null; }
  }
  dispose() { this.stop(); }
}

export const localSearchInfo = Object.freeze({
  id: "karo-alphabeta-v1",
  name: "Karo Suchengine (Zwischenlösung)",
  available: true,
  calibrated: false,
  supportsMultiPv: true,
  maxDepth: 5,
  source: "Eigenentwicklung in diesem Repository",
  thirdPartyLicense: null,
  repositoryLicense: "nicht deklariert",
});
