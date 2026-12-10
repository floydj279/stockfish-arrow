// GPL-3.0-or-later. UCI lifecycle is serialized so stale searches cannot leak into a new position.
// Unmodified worker from npm stockfish@17.1.0, lite single-threaded build 03e3232.
// Keep this filename and its same-name .wasm companion together in vendor/.
export const ENGINE_WORKER_PATH = 'vendor/stockfish-17.1-lite-single-03e3232.js';
const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
/** Enough candidate lines to score every legal move of an ordinary position. */
export const MAX_MULTIPV = 64;

export function parseInfo(line) {
  if (!line.startsWith('info ')) return null;
  const depth = line.match(/\bdepth (\d+)/);
  const score = line.match(/\bscore (cp|mate) (-?\d+)/);
  const pv = line.match(/\bpv (.+)$/);
  const multipv = line.match(/\bmultipv (\d+)/);
  return {
    depth: depth ? Number(depth[1]) : undefined,
    score: score ? {type: score[1], value: Number(score[2]), pov: 'side-to-move'} : undefined,
    pv: pv ? pv[1].split(' ').filter(move => UCI_MOVE.test(move)).slice(0, 40) : undefined,
    ...(multipv ? {multipv: Number(multipv[1])} : {}),
    // A bound is a search in progress, not a verdict on the move.
    ...(/\b(?:upper|lower)bound\b/.test(line) ? {bound: true} : {}),
  };
}

/** Clean the optional search controls of a request; bad values fall back to a plain search. */
export function searchOptions(request = {}) {
  const multipv = Math.max(1, Math.min(MAX_MULTIPV, Math.floor(Number(request.multipv) || 1)));
  const searchmoves = Array.isArray(request.searchmoves)
    ? [...new Set(request.searchmoves.filter(move => typeof move === 'string' && UCI_MOVE.test(move)))].slice(0, 64)
    : [];
  return {multipv, searchmoves};
}

export class EngineController {
  constructor(workerFactory, options = {}) {
    this.workerFactory = workerFactory;
    this.worker = null;
    this.state = 'idle';
    this.pending = new Map();
    this.active = null;
    this.timer = null;
    this.idleTimer = null;
    this.lastFen = null;
    this.maxQueue = options.maxQueue || 8;
    this.idleTimeout = options.idleTimeout ?? 60000;
  }

  analyze(request) {
    return new Promise(resolve => {
      this.cancel(request.clientId, undefined, {keepWarm: true});
      if (this.pending.size >= this.maxQueue) {
        resolve(this.result(request, {ok: false, error: 'Several boards are analyzing. Try again shortly.'}));
        return;
      }
      this.pending.set(request.clientId, {...request, ...searchOptions(request), resolve, settled: false,
        info: {score: null, depth: 0, pv: []}, lines: new Map()});
      this.pump();
    });
  }

  result(job, data) {
    return {requestId: job.requestId, fen: job.fen, ...data};
  }

  settle(job, data) {
    if (!job || job.settled) return;
    job.settled = true;
    job.resolve(this.result(job, data));
  }

  cancel(clientId, requestId, {keepWarm = false} = {}) {
    let cancelled = false;
    const pending = this.pending.get(clientId);
    const matches = job => job && (requestId === undefined || requestId === job.requestId);
    if (matches(pending)) {
      this.pending.delete(clientId);
      this.settle(pending, {ok: false, cancelled: true, error: 'Analysis cancelled.'});
      cancelled = true;
    }
    if (this.active?.clientId === clientId && matches(this.active) && !this.active.cancelled) {
      this.active.cancelled = true;
      this.settle(this.active, {ok: false, cancelled: true, error: 'Analysis cancelled.'});
      if (!keepWarm && !this.pending.size) {
        this.active = null;
        this.destroyWorker();
        return true;
      }
      this.state = 'stopping';
      this.worker.postMessage('stop');
      this.setTimer(() => {
        this.destroyWorker();
        this.active = null;
        this.pump();
      }, 2000);
      cancelled = true;
    }
    // An explicit disable/tab-close should stop compilation too, not only search.
    // Replacements keep the initialized engine warm while a new request is queued.
    if (!keepWarm && !this.active && !this.pending.size) this.destroyWorker();
    return cancelled;
  }

  setTimer(callback, delay) {
    clearTimeout(this.timer);
    this.timer = setTimeout(callback, delay);
  }

  startWorker() {
    try {
      this.worker = this.workerFactory();
      this.state = 'loading';
      const worker = this.worker;
      worker.onmessage = event => {
        if (worker !== this.worker) return;
        String(event.data).split(/\r?\n/).forEach(line => this.onLine(line.trim()));
      };
      worker.onerror = event => {
        event.preventDefault?.();
        if (worker === this.worker) this.fail('Stockfish could not load. Check the bundled engine files and reload the extension.');
      };
      this.setTimer(() => this.fail('Stockfish took too long to initialize.'), 20000);
      worker.postMessage('uci');
    } catch (error) {
      this.fail(`Stockfish could not start: ${error.message}`);
    }
  }

  pump() {
    clearTimeout(this.idleTimer);
    if (!this.pending.size) {
      if (!this.active && this.worker && this.state === 'ready') {
        this.idleTimer = setTimeout(() => this.destroyWorker(), this.idleTimeout);
      }
      return;
    }
    if (!this.worker) { this.startWorker(); return; }
    if (this.state !== 'ready' || this.active) return;
    const [clientId, job] = this.pending.entries().next().value;
    this.pending.delete(clientId);
    this.active = job;
    this.state = 'searching';
    // Only an explicit follow-up search of the same position keeps what the
    // engine already learned; every other search starts from a clean slate.
    if (!(job.keepHash === true && job.fen === this.lastFen)) this.worker.postMessage('ucinewgame');
    this.lastFen = job.fen;
    this.worker.postMessage(`setoption name MultiPV value ${job.multipv}`);
    this.worker.postMessage(`position fen ${job.fen}`);
    // "searchmoves" must come last: the engine reads every remaining word as a move.
    this.worker.postMessage(`go depth ${job.depth} movetime ${job.movetime}${job.searchmoves.length ? ` searchmoves ${job.searchmoves.join(' ')}` : ''}`);
    this.setTimer(() => this.fail('Stockfish did not finish in time. Try a shorter analysis.'), job.movetime + 10000);
  }

  onLine(line) {
    if (this.state === 'loading' && line === 'uciok') {
      this.worker.postMessage('setoption name Hash value 32');
      this.worker.postMessage('setoption name Threads value 1');
      this.worker.postMessage('isready');
      return;
    }
    if (this.state === 'loading' && line === 'readyok') {
      clearTimeout(this.timer);
      this.state = 'ready';
      this.pump();
      return;
    }
    if (!this.active) return;
    if (line.startsWith('info ') && this.state === 'searching') {
      this.onInfo(this.active, parseInfo(line));
    }
    if (!line.startsWith('bestmove ')) return;
    clearTimeout(this.timer);
    const job = this.active;
    const candidate = line.split(/\s+/)[1];
    const move = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(candidate) ? candidate : null;
    if (!job.cancelled) {
      if (!move && !['(none)', '0000'].includes(candidate)) {
        this.settle(job, {ok: false, error: 'Stockfish returned an invalid move.'});
      } else {
        this.settle(job, {ok: true, bestmove: move, ...job.info, ...this.candidates(job, move)});
      }
    }
    this.active = null;
    this.state = 'ready';
    this.pump();
  }

  onInfo(job, info) {
    if (info.bound) return;
    const rank = info.multipv || 1;
    if (rank === 1) {
      for (const key of ['depth', 'score', 'pv']) if (info[key] !== undefined) job.info[key] = info[key];
    }
    const move = info.pv?.[0];
    if (!move || !info.score) return;
    job.lines.set(rank, {move, score: info.score, depth: info.depth, pv: info.pv});
  }

  /** Extra result fields for searches that asked for several candidate moves. */
  candidates(job, bestmove) {
    if (job.multipv === 1) return {};
    const lines = [...job.lines.entries()].sort((a, b) => a[0] - b[0]).map(entry => entry[1]);
    // The engine's final answer always leads, even if the last depth was cut short.
    const lead = lines.findIndex(line => line.move === bestmove);
    if (lead > 0) lines.unshift(...lines.splice(lead, 1));
    return {lines};
  }

  destroyWorker() {
    clearTimeout(this.timer);
    clearTimeout(this.idleTimer);
    this.worker?.terminate();
    this.worker = null;
    this.lastFen = null;
    this.state = 'idle';
  }

  fail(error) {
    this.settle(this.active, {ok: false, error});
    this.active = null;
    for (const job of this.pending.values()) this.settle(job, {ok: false, error});
    this.pending.clear();
    this.destroyWorker();
  }

  dispose() { this.fail('Engine closed.'); }
}

if (globalThis.chrome?.runtime?.onMessage && globalThis.Worker) {
  const engine = new EngineController(() => new Worker(chrome.runtime.getURL(ENGINE_WORKER_PATH)));
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.target !== 'stockfish-offscreen' || sender.id !== chrome.runtime.id || sender.tab) return;
    if (message.type === 'ANALYZE') {
      engine.analyze(message).then(sendResponse);
      return true;
    }
    if (message.type === 'CANCEL') {
      sendResponse({ok: true, requestId: message.requestId, cancelled: engine.cancel(message.clientId, message.requestId)});
    }
  });
}
