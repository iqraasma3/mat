// لوحة الشطرنج: رسم القطع، الإحداثيات، التمييز، اللمس
import { PIECES } from './pieces.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const AR_FILES = ['أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د'];
const PIECE_NAME = { p: 'بيدق', n: 'حصان', b: 'فيل', r: 'رخ', q: 'وزير', k: 'ملك' };

export function pieceSvg(type, color) {
  const key = color + type;
  return `<svg class="pc pc-${color}" viewBox="0 0 45 45" aria-hidden="true" focusable="false">${PIECES[key] || ''}</svg>`;
}

export class Board {
  constructor(root, opts = {}) {
    this.root = root;
    this.onSquare = opts.onSquare || (() => {});
    this.orientation = opts.orientation || 'w';
    this.root.classList.add('board');
    this.root.setAttribute('role', 'grid');
    this.root.innerHTML = '';
    this.cells = [];
    for (let i = 0; i < 64; i++) {
      const c = document.createElement('div');
      c.className = 'sq';
      c.setAttribute('role', 'gridcell');
      this.root.appendChild(c);
      this.cells.push(c);
    }
    this.root.addEventListener('click', (e) => {
      const cell = e.target.closest('.sq');
      if (!cell || !cell.dataset.sq) return;
      this.onSquare(cell.dataset.sq);
    });
  }

  setOrientation(o) {
    this.orientation = o === 'b' ? 'b' : 'w';
  }

  /** fen: وضعية، وخيارات التمييز */
  render(fen, opts = {}) {
    const { lastMove = null, selected = null, targets = [], check = null, hint = null } = opts;
    const boardPart = (fen || '').split(' ')[0];
    const rows = boardPart.split('/');
    const map = {};
    for (let r = 0; r < 8 && r < rows.length; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (/\d/.test(ch)) f += Number(ch);
        else {
          if (f < 8) map[FILES[f] + (8 - r)] = ch;
          f++;
        }
      }
    }
    const files = this.orientation === 'w' ? FILES : [...FILES].reverse();
    const ranks = this.orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
    const targetMap = new Map(targets.map((t) => [t.to, t]));

    let i = 0;
    for (const rank of ranks) {
      for (const file of files) {
        const sq = file + rank;
        const cell = this.cells[i++];
        const isLight = (FILES.indexOf(file) + rank) % 2 === 0;
        const cls = ['sq', isLight ? 'light' : 'dark'];
        if (lastMove && (sq === lastMove.from || sq === lastMove.to)) cls.push('last');
        if (selected === sq) cls.push('sel');
        if (hint === sq) cls.push('hint');
        if (check === sq) cls.push('check');
        const t = targetMap.get(sq);
        if (t) cls.push(t.captured ? 'target-cap' : 'target');
        cell.className = cls.join(' ');
        cell.dataset.sq = sq;

        let html = '';
        const piece = map[sq];
        if (piece) {
          const isWhite = piece === piece.toUpperCase();
          const type = piece.toLowerCase();
          html += `<div class="piece ${isWhite ? 'w' : 'b'}">${pieceSvg(type, isWhite ? 'w' : 'b')}</div>`;
          cell.setAttribute('aria-label', sq + ' ' + (isWhite ? 'أبيض ' : 'أسود ') + (PIECE_NAME[type] || ''));
        } else {
          cell.setAttribute('aria-label', sq);
        }
        if (rank === ranks[7]) {
          html += `<span class="coord coord-file">${AR_FILES[FILES.indexOf(file)]}</span>`;
        }
        if (file === files[0]) {
          html += `<span class="coord coord-rank">${rank}</span>`;
        }
        cell.innerHTML = html;
      }
    }
  }

  setInteractive(on) {
    this.root.classList.toggle('locked', !on);
  }
}
