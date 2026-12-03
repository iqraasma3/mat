// غلاف بسيط حول ستوكفيش (WASM) يعمل في عامل ويب مستقل
function parseInfo(line) {
  const t = line.split(/\s+/);
  const d = { depth: 0, multipv: 1, cp: null, mate: null, pv: [] };
  for (let i = 0; i < t.length; i++) {
    switch (t[i]) {
      case 'depth': d.depth = +t[++i] || 0; break;
      case 'multipv': d.multipv = +t[++i] || 1; break;
      case 'score': {
        const kind = t[++i];
        const val = +t[++i];
        if (kind === 'cp') d.cp = val;
        else if (kind === 'mate') d.mate = val;
        break;
      }
      case 'pv':
        d.pv = t.slice(i + 1);
        i = t.length;
        break;
      default: break;
    }
  }
  return d;
}

export class Engine {
  constructor(url) {
    this.url = url;
    this.worker = null;
    this.ready = false;
    this.failed = false;
    this.gen = 0;
    this.queue = Promise.resolve();
    this.initPromise = null;
    this.current = null;
  }

  init() {
    if (this.initPromise) return this.initPromise;
    this.initPromise = new Promise((resolve, reject) => {
      try {
        this.worker = new Worker(this.url);
      } catch (e) {
        this.failed = true;
        reject(e);
        return;
      }
      this._resolveInit = resolve;
      this._rejectInit = reject;
      this.worker.onerror = () => {
        this.failed = true;
        if (this._rejectInit) this._rejectInit(new Error('engine-error'));
      };
      this.worker.onmessage = (ev) => {
        const data = ev && ev.data;
        if (typeof data === 'string') this._onLine(data);
      };
      this._post('uci');
      setTimeout(() => {
        if (!this.ready && !this.failed) {
          this.failed = true;
          if (this._rejectInit) this._rejectInit(new Error('engine-timeout'));
        }
      }, 30000);
    });
    return this.initPromise;
  }

  _post(cmd) {
    if (this.worker) this.worker.postMessage(cmd);
  }

  _onLine(line) {
    if (line === 'uciok') {
      this._post('setoption name Hash value 32');
      this._post('isready');
      return;
    }
    if (line === 'readyok') {
      if (!this.ready) {
        this.ready = true;
        if (this._resolveInit) this._resolveInit();
      }
      return;
    }
    if (this.current) this.current(line);
  }

  newGame() {
    this._post('ucinewgame');
    this._post('isready');
  }

  stop() {
    this.gen++;
    this._post('stop');
  }

  /** يبحث ويعيد أفضل نقلة مع أفضل ثلاث خطوط */
  analyse(opts) {
    const id = ++this.gen;
    const run = () => this._run(id, opts);
    const p = this.queue.then(run, run);
    this.queue = p.then(() => undefined, () => undefined);
    return p;
  }

  _run(id, opts) {
    if (id !== this.gen || !this.ready || !this.worker) return Promise.resolve(null);
    const { fen, multipv = 1, skill = 20, depth = 0, movetime = 600 } = opts || {};
    return new Promise((resolve) => {
      const lines = new Map();
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        this.current = null;
        resolve({ best: null, lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv), id, timeout: true });
      }, 30000);
      this.current = (line) => {
        if (line.startsWith('info') && line.includes(' pv ')) {
          const d = parseInfo(line);
          if (d.pv.length) {
            const prev = lines.get(d.multipv);
            if (!prev || d.depth >= prev.depth) lines.set(d.multipv, d);
          }
        } else if (line.startsWith('bestmove')) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          const best = line.split(/\s+/)[1];
          this.current = null;
          resolve({ best, lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv), id });
        }
      };
      this._post('setoption name MultiPV value ' + multipv);
      this._post('setoption name Skill Level value ' + skill);
      this._post('position fen ' + fen);
      this._post(depth ? 'go depth ' + depth : 'go movetime ' + (movetime || 500));
    });
  }

  terminate() {
    if (this.worker) this.worker.terminate();
    this.worker = null;
    this.ready = false;
  }
}
