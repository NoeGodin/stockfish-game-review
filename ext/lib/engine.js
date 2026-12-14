// Stockfish (WASM, Web Worker) wrapper. One search at a time.
import { parseBestMove, parseInfoLine } from './uci.js';

export class Engine {
  constructor(workerUrl, { multiPv = 2 } = {}) {
    this.worker = new Worker(workerUrl);
    this.multiPv = multiPv;
    this.listener = null;
    this.chain = Promise.resolve();
    this.worker.onmessage = (e) => this.listener && this.listener(String(e.data));
    this.worker.onerror = (e) => this.listener && this.listener(`error ${e.message || 'worker'}`);
  }

  waitFor(predicate, send) {
    return new Promise((resolve, reject) => {
      this.listener = (line) => {
        if (line.startsWith('error ')) {
          this.listener = null;
          reject(new Error(`Stockfish: ${line.slice(6)}`));
          return;
        }
        const done = predicate(line);
        if (done !== undefined) {
          this.listener = null;
          resolve(done);
        }
      };
      send.forEach((cmd) => this.worker.postMessage(cmd));
    });
  }

  async init() {
    await this.waitFor((l) => (l === 'uciok' ? true : undefined), ['uci']);
    await this.waitFor((l) => (l === 'readyok' ? true : undefined), [
      `setoption name MultiPV value ${this.multiPv}`,
      'setoption name Hash value 32',
      'isready',
    ]);
  }

  /** @returns {Promise<{ lines: {evaluation, pv, depth}[], best: string|null }>} */
  analyse(fen, depth) {
    const run = () => {
      const side = fen.split(' ')[1];
      const lines = [];
      return this.waitFor((line) => {
        const info = parseInfoLine(line, side);
        if (info) lines[info.multipv - 1] = info;
        const best = parseBestMove(line);
        if (best === undefined) return undefined;
        return { lines: lines.filter(Boolean), best };
      }, [`position fen ${fen}`, `go depth ${depth}`]);
    };
    this.chain = this.chain.then(run, run);
    return this.chain;
  }

  terminate() {
    this.worker.terminate();
  }
}
