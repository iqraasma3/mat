import { Chess } from './chess.js';
import { Board, pieceSvg } from './board.js';
import { Engine } from './engine.js';
import { arabicSan, moveReason, formatEval, whiteShare, describeScore } from './coach.js';
import { PUZZLES } from './puzzles.js';
import { BRAND, LEVELS } from './config.js';

const $ = (id) => document.getElementById(id);

/* ---------------- الهوية ---------------- */
document.title = BRAND.name + ' — ' + BRAND.tagline;
$('brand-name').textContent = BRAND.name;
$('brand-tag').textContent = BRAND.tagline;
if ($('foot-name')) $('foot-name').textContent = BRAND.name;

/* ---------------- المحرك ---------------- */
const engine = new Engine('stockfish.js');
let engineState = 'idle';

function setPill(text, cls) {
  const p = $('engine-pill');
  p.textContent = text;
  p.className = 'pill' + (cls ? ' ' + cls : '');
}

async function ensureEngine() {
  if (engineState === 'ready') return true;
  if (engineState === 'loading') {
    try { await engine.init(); } catch (e) { engineState = 'failed'; return false; }
    return engineState === 'ready';
  }
  engineState = 'loading';
  setPill('تحميل المحرك…', 'warn');
  try {
    await engine.init();
    engineState = 'ready';
    setPill('المحرك جاهز', 'ok');
    return true;
  } catch (e) {
    engineState = 'failed';
    setPill('وضع بسيط', 'warn');
    return false;
  }
}

/* ---------------- أدوات ---------------- */
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function findKing(chess, color) {
  for (const f of FILES) {
    for (let r = 1; r <= 8; r++) {
      const sq = f + r;
      const p = chess.get(sq);
      if (p && p.type === 'k' && p.color === color) return sq;
    }
  }
  return null;
}

function statusOf(chess) {
  if (chess.isCheckmate()) {
    return { text: 'كش مات — فاز ' + (chess.turn() === 'w' ? 'الأسود' : 'الأبيض'), kind: 'over' };
  }
  if (chess.isStalemate()) return { text: 'تعادل — جمود', kind: 'over' };
  if (chess.isInsufficientMaterial()) return { text: 'تعادل — مادة غير كافية', kind: 'over' };
  if (chess.isThreefoldRepetition()) return { text: 'تعادل — تكرار الوضع', kind: 'over' };
  if (chess.isDraw()) return { text: 'تعادل', kind: 'over' };
  const side = chess.turn() === 'w' ? 'الأبيض' : 'الأسود';
  if (chess.isCheck()) return { text: 'كش على ' + side, kind: 'check' };
  return { text: 'الدور ' + (chess.turn() === 'w' ? 'للأبيض' : 'للأسود'), kind: 'turn' };
}

function renderMoves(ol, history) {
  ol.innerHTML = '';
  for (let i = 0; i < history.length; i += 2) {
    const li = document.createElement('li');
    const n = document.createElement('span');
    n.className = 'mn';
    n.textContent = (i / 2 + 1) + '.';
    const w = document.createElement('span');
    w.className = 'mw';
    w.textContent = arabicSan(history[i]);
    const b = document.createElement('span');
    b.className = 'mb';
    b.textContent = history[i + 1] ? arabicSan(history[i + 1]) : '';
    li.append(n, w, b);
    ol.appendChild(li);
  }
  ol.scrollTop = ol.scrollHeight;
}

function sanOf(fen, uci) {
  if (!uci || uci.length < 4) return '';
  try {
    const c = new Chess(fen);
    const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
    return mv ? mv.san : '';
  } catch (e) { return ''; }
}

function coachHtml(fen, res, turn) {
  const lines = (res.lines || []).slice(0, 3);
  if (!lines.length) return '<div class="coach-empty">لا توجد خطوط واضحة.</div>';
  return lines.map((l, i) => {
    const uci = l.pv && l.pv[0] ? l.pv[0] : '';
    const san = sanOf(fen, uci);
    const cpWhite = l.cp !== null && l.cp !== undefined ? (turn === 'w' ? l.cp : -l.cp) : null;
    const mateWhite = l.mate !== null && l.mate !== undefined ? (turn === 'w' ? l.mate : -l.mate) : null;
    const reason = moveReason(fen, uci);
    const ev = formatEval(cpWhite, mateWhite);
    return '<div class="coach-line' + (i === 0 ? ' best' : '') + '">' +
      '<span class="rank">' + (i + 1) + '</span>' +
      '<div class="cl-body"><b>' + (san ? arabicSan(san) : uci) + '</b>' +
      '<span class="reason">' + reason + '</span></div>' +
      '<span class="ev">' + ev + '</span></div>';
  }).join('');
}

function fallbackMove(chess, level) {
  const moves = chess.moves({ verbose: true });
  if (!moves.length) return null;
  const val = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 };
  const scored = moves.map((m) => {
    let s = m.captured ? val[m.captured] * 10 : 0;
    if (m.promotion) s += 80;
    s += Math.random() * (level >= 2 ? 4 : 30);
    return { m, s };
  });
  scored.sort((a, b) => b.s - a.s);
  return scored[0].m;
}

/* ---------------- اختيار النقلات ---------------- */
class Picker {
  constructor(getChess, canMove, play) {
    this.getChess = getChess;
    this.canMove = canMove;
    this.play = play;
    this.selected = null;
    this.refresh = () => {};
  }
  reset() { this.selected = null; }
  targets() {
    const chess = this.getChess();
    if (!this.selected) return [];
    return chess.moves({ square: this.selected, verbose: true })
      .map((m) => ({ to: m.to, captured: !!m.captured }));
  }
  click(sq) {
    const chess = this.getChess();
    const color = this.canMove();
    if (!color) return;
    if (this.selected) {
      const legal = chess.moves({ square: this.selected, verbose: true }).filter((m) => m.to === sq);
      if (legal.length) {
        const promo = legal[0].promotion || null;
        const from = this.selected;
        this.selected = null;
        this.play(from, sq, promo);
        return;
      }
      if (this.selected === sq) { this.selected = null; this.refresh(); return; }
    }
    const piece = chess.get(sq);
    if (piece && piece.color === color) { this.selected = sq; this.refresh(); }
    else { this.selected = null; this.refresh(); }
  }
}

/* ---------------- ترقية البيدق ---------------- */
let promoResolve = null;
function askPromotion(color) {
  return new Promise((resolve) => {
    const box = $('promo-box');
    box.innerHTML = '';
    ['q', 'r', 'b', 'n'].forEach((t) => {
      const b = document.createElement('button');
      b.className = 'promo-btn';
      b.type = 'button';
      b.innerHTML = pieceSvg(t, color === 'w' ? 'w' : 'b');
      b.onclick = (e) => { e.stopPropagation(); closePromo(t); };
      box.appendChild(b);
    });
    $('promo').hidden = false;
    promoResolve = resolve;
  });
}
function closePromo(value) {
  $('promo').hidden = true;
  if (promoResolve) { const r = promoResolve; promoResolve = null; r(value); }
}
$('promo').addEventListener('click', (e) => { if (e.target.id === 'promo') closePromo(null); });

/* ---------------- اللوحات ---------------- */
const boards = {
  play: new Board($('board-play'), { onSquare: (sq) => pickPlay.click(sq) }),
  local: new Board($('board-local'), { onSquare: (sq) => pickLocal.click(sq) }),
  analysis: new Board($('board-analysis'), { onSquare: (sq) => pickAnalysis.click(sq) }),
  puzzles: new Board($('board-puzzles'), { onSquare: (sq) => pickPuz.click(sq) }),
};

/* ================= لعب ضد الكمبيوتر ================= */
const play = {
  chess: new Chess(),
  human: 'w',
  orient: 'w',
  level: 1,
  busy: false,
  over: false,
  lastMove: null,
  coachOn: true,
  coachToken: 0,
};

const pickPlay = new Picker(
  () => play.chess,
  () => (play.busy || play.over ? null : (play.chess.turn() === play.human ? play.human : null)),
  (f, t, p) => playMove(f, t, p),
);
pickPlay.refresh = () => renderPlay();

function renderPlay() {
  const c = play.chess;
  const checkSq = c.isCheck() ? findKing(c, c.turn()) : null;
  boards.play.setOrientation(play.orient);
  boards.play.render(c.fen(), {
    lastMove: play.lastMove,
    selected: pickPlay.selected,
    targets: pickPlay.targets(),
    check: checkSq,
  });
  const st = statusOf(c);
  const el = $('status-play');
  if (play.busy) { el.textContent = 'المحرك يفكّر…'; el.className = 'status thinking'; }
  else { el.textContent = st.text; el.className = 'status ' + st.kind; }
  renderMoves($('moves-play'), c.history());
  boards.play.setInteractive(!play.busy && !play.over && c.turn() === play.human);
}

function newPlayGame() {
  play.chess = new Chess();
  play.over = false;
  play.busy = false;
  play.lastMove = null;
  play.orient = play.human;
  play.coachToken++;
  pickPlay.reset();
  renderPlay();
  if (play.human === 'b') engineTurn();
  else if (play.coachOn) runPlayCoach();
}

async function playMove(from, to, promo) {
  if (play.busy || play.over) return;
  if (play.chess.turn() !== play.human) return;
  let p = promo;
  if (promo) {
    p = await askPromotion(play.human);
    if (!p) { renderPlay(); return; }
  }
  let mv;
  try { mv = play.chess.move({ from, to, promotion: p || 'q' }); } catch (e) { mv = null; }
  if (!mv) { renderPlay(); return; }
  play.lastMove = { from: mv.from, to: mv.to };
  renderPlay();
  if (play.chess.isGameOver()) { play.over = true; renderPlay(); return; }
  engineTurn();
}

async function engineTurn() {
  if (play.over || play.chess.turn() === play.human) return;
  play.busy = true;
  renderPlay();
  const lvl = LEVELS[play.level];
  let uci = null;
  const ok = await ensureEngine();
  if (ok) {
    const res = await engine.analyse({
      fen: play.chess.fen(),
      multipv: lvl.multipv,
      skill: lvl.skill,
      depth: lvl.depth,
      movetime: lvl.movetime,
    });
    if (res && res.best) {
      uci = res.best;
      if (lvl.random > 0 && res.lines.length > 1 && Math.random() < lvl.random) {
        const pool = res.lines.slice(0, Math.min(3, res.lines.length));
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick.pv && pick.pv[0]) uci = pick.pv[0];
      }
    }
  }
  if (!uci) {
    const fb = fallbackMove(play.chess, play.level);
    if (fb) uci = fb.from + fb.to + (fb.promotion || '');
  }
  if (!uci) { play.busy = false; renderPlay(); return; }
  let mv = null;
  try {
    mv = play.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
  } catch (e) { mv = null; }
  if (!mv) {
    const fb = fallbackMove(play.chess, play.level);
    if (fb) { try { mv = play.chess.move(fb); } catch (e) { mv = null; } }
  }
  play.busy = false;
  if (mv) play.lastMove = { from: mv.from, to: mv.to };
  if (play.chess.isGameOver()) play.over = true;
  renderPlay();
  if (!play.over && play.coachOn) runPlayCoach();
}

async function runPlayCoach() {
  const box = $('coach-play');
  if (!play.coachOn) { box.innerHTML = '<div class="coach-empty">المدرّب مغلق — شغّله لترى أفضل ثلاث نقلات.</div>'; return; }
  if (play.over) { box.innerHTML = '<div class="coach-empty">انتهت اللعبة.</div>'; return; }
  if (play.chess.turn() !== play.human) { box.innerHTML = '<div class="coach-empty">ينتظر دورك…</div>'; return; }
  const token = ++play.coachToken;
  box.innerHTML = '<div class="coach-empty">يحلّل الوضعية…</div>';
  const ok = await ensureEngine();
  if (!ok) { box.innerHTML = '<div class="coach-empty">المحرك غير متاح على هذا الجهاز.</div>'; return; }
  const fen = play.chess.fen();
  const res = await engine.analyse({ fen, multipv: 3, depth: 14, movetime: 1200 });
  if (token !== play.coachToken) return;
  if (!res) { box.innerHTML = '<div class="coach-empty">تعذّر التحليل.</div>'; return; }
  box.innerHTML = coachHtml(fen, res, play.chess.turn());
}

function undoPlay() {
  if (play.busy) return;
  const hist = play.chess.history({ verbose: true });
  if (!hist.length) return;
  play.chess.undo();
  if (play.chess.turn() !== play.human && play.chess.history().length) play.chess.undo();
  play.over = false;
  const h = play.chess.history({ verbose: true });
  play.lastMove = h.length ? { from: h[h.length - 1].from, to: h[h.length - 1].to } : null;
  pickPlay.reset();
  renderPlay();
  if (play.coachOn) runPlayCoach();
}

/* ================= لاعبان على جهاز واحد ================= */
const local = { chess: new Chess(), orient: 'w', lastMove: null, over: false };
const pickLocal = new Picker(
  () => local.chess,
  () => (local.over ? null : local.chess.turn()),
  (f, t, p) => localMove(f, t, p),
);
pickLocal.refresh = () => renderLocal();

function renderLocal() {
  const c = local.chess;
  boards.local.setOrientation(local.orient);
  boards.local.render(c.fen(), {
    lastMove: local.lastMove,
    selected: pickLocal.selected,
    targets: pickLocal.targets(),
    check: c.isCheck() ? findKing(c, c.turn()) : null,
  });
  const st = statusOf(c);
  $('status-local').textContent = st.text;
  $('status-local').className = 'status ' + st.kind;
  renderMoves($('moves-local'), c.history());
  boards.local.setInteractive(!local.over);
}

async function localMove(from, to, promo) {
  if (local.over) return;
  let p = promo;
  if (promo) {
    p = await askPromotion(local.chess.turn());
    if (!p) { renderLocal(); return; }
  }
  let mv = null;
  try { mv = local.chess.move({ from, to, promotion: p || 'q' }); } catch (e) { mv = null; }
  if (!mv) { renderLocal(); return; }
  local.lastMove = { from: mv.from, to: mv.to };
  if (local.chess.isGameOver()) local.over = true;
  renderLocal();
}

function newLocalGame() {
  local.chess = new Chess();
  local.over = false;
  local.lastMove = null;
  pickLocal.reset();
  renderLocal();
}

function undoLocal() {
  const hist = local.chess.history({ verbose: true });
  if (!hist.length) return;
  local.chess.undo();
  local.over = false;
  const h = local.chess.history({ verbose: true });
  local.lastMove = h.length ? { from: h[h.length - 1].from, to: h[h.length - 1].to } : null;
  pickLocal.reset();
  renderLocal();
}

/* ================= لوحة التحليل ================= */
const analysis = { chess: new Chess(), orient: 'w', lastMove: null, token: 0, fen: null };
const pickAnalysis = new Picker(
  () => analysis.chess,
  () => analysis.chess.turn(),
  (f, t, p) => analysisMove(f, t, p),
);
pickAnalysis.refresh = () => renderAnalysis();

function renderAnalysis() {
  const c = analysis.chess;
  boards.analysis.setOrientation(analysis.orient);
  boards.analysis.render(c.fen(), {
    lastMove: analysis.lastMove,
    selected: pickAnalysis.selected,
    targets: pickAnalysis.targets(),
    check: c.isCheck() ? findKing(c, c.turn()) : null,
  });
  const st = statusOf(c);
  $('status-analysis').textContent = st.text;
  $('status-analysis').className = 'status ' + st.kind;
  renderMoves($('moves-analysis'), c.history());
}

async function analysisMove(from, to, promo) {
  let p = promo;
  if (promo) {
    p = await askPromotion(analysis.chess.turn());
    if (!p) { renderAnalysis(); return; }
  }
  let mv = null;
  try { mv = analysis.chess.move({ from, to, promotion: p || 'q' }); } catch (e) { mv = null; }
  if (!mv) { renderAnalysis(); return; }
  analysis.lastMove = { from: mv.from, to: mv.to };
  renderAnalysis();
  runAnalysisCoach();
}

function setEvalBar(cpWhite, mateWhite) {
  const pct = whiteShare(cpWhite, mateWhite);
  $('evalfill-analysis').style.height = pct.toFixed(1) + '%';
  $('evalnum-analysis').textContent = formatEval(cpWhite, mateWhite);
  $('evalnum-analysis').className = 'evalnum ' + (pct >= 50 ? 'up' : 'down');
  $('coach-sum').textContent = describeScore(cpWhite, mateWhite);
}

async function runAnalysisCoach() {
  const box = $('coach-analysis');
  const token = ++analysis.token;
  box.innerHTML = '<div class="coach-empty">يحلّل…</div>';
  $('coach-depth').textContent = '…';
  const ok = await ensureEngine();
  if (!ok) {
    box.innerHTML = '<div class="coach-empty">المحرك غير متاح على هذا الجهاز.</div>';
    return;
  }
  const fen = analysis.chess.fen();
  const res = await engine.analyse({ fen, multipv: 3, depth: 16, movetime: 1400 });
  if (token !== analysis.token) return;
  if (!res || !res.lines.length) { box.innerHTML = '<div class="coach-empty">تعذّر التحليل.</div>'; return; }
  const turn = analysis.chess.turn();
  box.innerHTML = coachHtml(fen, res, turn);
  const best = res.lines[0];
  const cpWhite = best.cp !== null && best.cp !== undefined ? (turn === 'w' ? best.cp : -best.cp) : null;
  const mateWhite = best.mate !== null && best.mate !== undefined ? (turn === 'w' ? best.mate : -best.mate) : null;
  setEvalBar(cpWhite, mateWhite);
  $('coach-depth').textContent = 'عمق ' + (best.depth || '—');
}

function resetAnalysis() {
  analysis.chess = new Chess();
  analysis.lastMove = null;
  pickAnalysis.reset();
  renderAnalysis();
  runAnalysisCoach();
}

function undoAnalysis() {
  const hist = analysis.chess.history({ verbose: true });
  if (!hist.length) return;
  analysis.chess.undo();
  const h = analysis.chess.history({ verbose: true });
  analysis.lastMove = h.length ? { from: h[h.length - 1].from, to: h[h.length - 1].to } : null;
  pickAnalysis.reset();
  renderAnalysis();
  runAnalysisCoach();
}

function loadFen() {
  const raw = $('fen-input').value.trim();
  if (!raw) return;
  try {
    const c = new Chess();
    const fen = raw.includes(' ') ? raw : raw + ' w - - 0 1';
    const ok = c.load(fen);
    if (!ok) throw new Error('bad');
    analysis.chess = c;
    analysis.lastMove = null;
    pickAnalysis.reset();
    renderAnalysis();
    runAnalysisCoach();
    $('fen-input').value = '';
  } catch (e) {
    $('fen-input').classList.add('bad');
    setTimeout(() => $('fen-input').classList.remove('bad'), 900);
  }
}

/* ================= الألغاز ================= */
const PUZ_KEY = 'mat.puzzles.v1';
function loadSolved() {
  try {
    const raw = localStorage.getItem(PUZ_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) { return new Set(); }
}
function saveSolved(set) {
  try { localStorage.setItem(PUZ_KEY, JSON.stringify([...set])); } catch (e) { /* ignore */ }
}

const puz = {
  i: 0,
  chess: null,
  stage: 0,
  locked: false,
  lastMove: null,
  orient: 'w',
  msg: '',
  solved: loadSolved(),
};

const pickPuz = new Picker(
  () => puz.chess || new Chess(),
  () => (puz.locked || !puz.chess ? null : puz.chess.turn()),
  (f, t, p) => puzzleMove(f, t, p),
);
pickPuz.refresh = () => renderPuzzles();

function loadPuzzle(i) {
  puz.i = (i + PUZZLES.length) % PUZZLES.length;
  const p = PUZZLES[puz.i];
  puz.chess = new Chess(p.fen);
  puz.stage = 0;
  puz.locked = false;
  puz.lastMove = null;
  puz.orient = puz.chess.turn();
  puz.msg = p.mate === 1 ? 'أوجد المات في نقلة واحدة.' : 'مات في نقلتين — ابدأ أنت.';
  pickPuz.reset();
  renderPuzzles();
}

function renderPuzzles() {
  if (!puz.chess) return;
  const c = puz.chess;
  boards.puzzles.setOrientation(puz.orient);
  boards.puzzles.render(c.fen(), {
    lastMove: puz.lastMove,
    selected: pickPuz.selected,
    targets: pickPuz.targets(),
    check: c.isCheck() ? findKing(c, c.turn()) : null,
  });
  const st = statusOf(c);
  $('status-puzzles').textContent = st.text;
  $('status-puzzles').className = 'status ' + st.kind;
  boards.puzzles.setInteractive(!puz.locked && !c.isGameOver());
  const p = PUZZLES[puz.i];
  $('puzzle-title').textContent = 'اللغز ' + (puz.i + 1);
  $('puzzle-theme').textContent = p.theme + ' · مات في ' + p.mate + (p.mate === 1 ? ' نقلة' : ' نقلتين');
  $('puzzle-msg').textContent = puz.msg;
  $('puzzle-count').textContent = 'حللت ' + puz.solved.size + ' من ' + PUZZLES.length;
  const dots = $('puzzle-dots');
  dots.innerHTML = '';
  PUZZLES.forEach((pp, idx) => {
    const d = document.createElement('button');
    d.className = 'dot' + (puz.solved.has(pp.fen) ? ' done' : '') + (idx === puz.i ? ' cur' : '');
    d.textContent = idx + 1;
    d.onclick = () => loadPuzzle(idx);
    dots.appendChild(d);
  });
}

async function puzzleMove(from, to, promo) {
  if (!puz.chess || puz.locked) return;
  const p = PUZZLES[puz.i];
  const c = puz.chess;
  const uci = from + to + (promo || '');
  if (puz.stage === 0) {
    if (!p.accept.includes(uci)) { puzzleWrong(); return; }
    let p2 = promo;
    if (promo) {
      p2 = await askPromotion(c.turn());
      if (!p2) { renderPuzzles(); return; }
      if (!p.accept.includes(from + to + p2)) { puzzleWrong(); return; }
    }
    let mv = null;
    try { mv = c.move({ from, to, promotion: p2 || 'q' }); } catch (e) { mv = null; }
    if (!mv) { puzzleWrong(); return; }
    puz.lastMove = { from: mv.from, to: mv.to };
    puz.stage = 1;
    if (c.isCheckmate()) { puzzleSolved(); return; }
    puz.locked = true;
    puz.msg = 'صحيح — الآن أكمل المات.';
    renderPuzzles();
    setTimeout(() => {
      const replies = c.moves({ verbose: true });
      if (!replies.length) { puz.locked = false; renderPuzzles(); return; }
      const r = replies[Math.floor(Math.random() * replies.length)];
      let rmv = null;
      try { rmv = c.move({ from: r.from, to: r.to, promotion: r.promotion }); } catch (e) { rmv = null; }
      if (!rmv) { puz.locked = false; renderPuzzles(); return; }
      puz.lastMove = { from: rmv.from, to: rmv.to };
      puz.stage = 2;
      puz.locked = false;
      puz.msg = 'دورك — أنهِ المات.';
      renderPuzzles();
    }, 500);
  } else if (puz.stage === 2) {
    const prevLast = puz.lastMove;
    let p2 = promo;
    if (promo) {
      p2 = await askPromotion(c.turn());
      if (!p2) { renderPuzzles(); return; }
    }
    let mv = null;
    try { mv = c.move({ from, to, promotion: p2 || 'q' }); } catch (e) { mv = null; }
    if (!mv) { renderPuzzles(); return; }
    puz.lastMove = { from: mv.from, to: mv.to };
    if (c.isCheckmate()) { puzzleSolved(); return; }
    c.undo();
    puz.lastMove = prevLast;
    puz.msg = 'ليست كش مات — جرّب نقلة أخرى.';
    renderPuzzles();
  }
}

function puzzleWrong() {
  puz.msg = 'ليست النقلة الصحيحة. جرّب مرة أخرى.';
  const b = $('board-puzzles');
  b.classList.remove('shake');
  void b.offsetWidth;
  b.classList.add('shake');
  pickPuz.reset();
  renderPuzzles();
}

function puzzleSolved() {
  const p = PUZZLES[puz.i];
  puz.solved.add(p.fen);
  saveSolved(puz.solved);
  puz.locked = true;
  puz.msg = 'أحسنت! ' + (p.mate === 1 ? 'مات في نقلة.' : 'مات في نقلتين.');
  renderPuzzles();
  $('board-puzzles').classList.add('solved-flash');
  setTimeout(() => $('board-puzzles').classList.remove('solved-flash'), 1200);
}

/* ================= التنقل والأزرار ================= */
let currentView = 'play';

function showView(name) {
  if (!['play', 'local', 'analysis', 'puzzles'].includes(name)) name = 'play';
  currentView = name;
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === 'view-' + name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.view === name));
  if (name === 'play') renderPlay();
  if (name === 'local') renderLocal();
  if (name === 'analysis') { renderAnalysis(); runAnalysisCoach(); }
  if (name === 'puzzles') { if (!puz.chess) loadPuzzle(0); else renderPuzzles(); }
  try { history.replaceState(null, '', '#' + name); } catch (e) { /* ignore */ }
}

document.querySelectorAll('.tab').forEach((t) => {
  t.addEventListener('click', () => showView(t.dataset.view));
});

/* مستويات */
const levelsBox = $('levels');
LEVELS.forEach((lvl, i) => {
  const b = document.createElement('button');
  b.className = 'chip' + (i === play.level ? ' on' : '');
  b.textContent = lvl.name;
  b.dataset.level = String(i);
  b.onclick = () => {
    play.level = i;
    $('level-name').textContent = lvl.name;
    [...levelsBox.children].forEach((c) => c.classList.toggle('on', c.dataset.level === String(i)));
  };
  levelsBox.appendChild(b);
});
$('level-name').textContent = LEVELS[play.level].name;

/* الجانب */
document.querySelectorAll('#sides .chip').forEach((b) => {
  b.onclick = () => {
    play.human = b.dataset.side;
    document.querySelectorAll('#sides .chip').forEach((x) => x.classList.toggle('on', x === b));
    newPlayGame();
  };
});

$('btn-new-play').onclick = () => newPlayGame();
$('btn-undo-play').onclick = () => undoPlay();
$('btn-flip-play').onclick = () => { play.orient = play.orient === 'w' ? 'b' : 'w'; renderPlay(); };
$('btn-resign-play').onclick = () => {
  if (play.over) return;
  play.over = true;
  $('status-play').textContent = 'استسلمت — فاز ' + (play.human === 'w' ? 'الأسود' : 'الأبيض');
  $('status-play').className = 'status over';
  boards.play.setInteractive(false);
};

$('coach-toggle').onclick = () => {
  play.coachOn = !play.coachOn;
  $('coach-toggle').classList.toggle('on', play.coachOn);
  $('coach-toggle').setAttribute('aria-pressed', String(play.coachOn));
  if (play.coachOn) runPlayCoach();
  else $('coach-play').innerHTML = '<div class="coach-empty">المدرّب مغلق — شغّله لترى أفضل ثلاث نقلات.</div>';
};

$('btn-new-local').onclick = () => newLocalGame();
$('btn-undo-local').onclick = () => undoLocal();
$('btn-flip-local').onclick = () => { local.orient = local.orient === 'w' ? 'b' : 'w'; renderLocal(); };

$('btn-undo-analysis').onclick = () => undoAnalysis();
$('btn-reset-analysis').onclick = () => resetAnalysis();
$('btn-flip-analysis').onclick = () => { analysis.orient = analysis.orient === 'w' ? 'b' : 'w'; renderAnalysis(); };
$('btn-load-fen').onclick = () => loadFen();
$('fen-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') loadFen(); });

$('btn-next-puzzle').onclick = () => loadPuzzle(puz.i + 1);
$('btn-retry-puzzle').onclick = () => loadPuzzle(puz.i);
$('btn-hint-puzzle').onclick = () => {
  const p = PUZZLES[puz.i];
  puz.msg = p.hint;
  renderPuzzles();
};
$('btn-flip-puzzles').onclick = () => { puz.orient = puz.orient === 'w' ? 'b' : 'w'; renderPuzzles(); };

/* ================= التشغيل ================= */
const initial = (location.hash || '').replace('#', '');
renderPlay();
renderLocal();
renderAnalysis();
loadPuzzle(0);
showView(initial || 'play');

// ابدأ تحميل المحرك مبكرًا حتى يكون جاهزًا عند أول نقلة
setTimeout(() => { ensureEngine(); }, 400);
