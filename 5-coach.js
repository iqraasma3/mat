import { Chess } from './chess.js';

export const PIECE_AR = { p: 'البيدق', n: 'الحصان', b: 'الفيل', r: 'الرخ', q: 'الوزير', k: 'الملك' };
const VALUE = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 };
const LETTER = { K: 'الملك', Q: 'الوزير', R: 'الرخ', B: 'الفيل', N: 'الحصان' };

/** يحوّل نقلة بصيغة SAN إلى عبارة عربية مقروءة */
export function arabicSan(san) {
  if (!san) return '';
  let s = String(san);
  let suffix = '';
  if (s.endsWith('#')) { suffix = ' مات'; s = s.slice(0, -1); }
  else if (s.endsWith('+')) { suffix = ' كش'; s = s.slice(0, -1); }
  if (s === 'O-O' || s === '0-0') return 'تبييت قصير' + suffix;
  if (s === 'O-O-O' || s === '0-0-0') return 'تبييت طويل' + suffix;
  const m = s.match(/^([KQRBN]?)([a-h]?)(x?)([a-h][1-8])(?:=([QRBN]))?$/);
  if (!m) return san;
  const [, piece, , cap, sq, promo] = m;
  const name = piece ? LETTER[piece] : 'البيدق';
  let out = name + (cap ? ' يأسر على ' : ' إلى ') + sq;
  if (promo) out += ' وترقّى إلى ' + LETTER[promo];
  return out + suffix;
}

/** جملة سبب قصيرة لنقلة المحرك */
export function moveReason(fen, uci) {
  if (!uci || uci.length < 4) return 'نقلة هادئة';
  const c = new Chess(fen);
  let mv = null;
  try {
    mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
  } catch (e) { return 'نقلة'; }
  if (!mv) return 'نقلة';
  if (c.isCheckmate()) return 'كش مات مباشر';

  const bits = [];
  if (mv.promotion) bits.push('ترقية البيدق إلى ' + PIECE_AR[mv.promotion]);
  if (mv.captured) bits.push('يأسر ' + PIECE_AR[mv.captured]);
  if (mv.flags.includes('k') || mv.flags.includes('q')) bits.push('تبييت يحمي الملك');
  if (c.isCheck()) bits.push('يعطي كش');

  const moved = c.get(mv.to);
  if (moved && bits.length < 2) {
    const targets = c.moves({ square: mv.to, verbose: true })
      .filter((x) => x.captured || x.flags.includes('e'));
    const strong = targets.filter((x) => VALUE[x.captured] >= VALUE[moved.type]);
    if (strong.length >= 2) bits.push('شوكة على قطعتين');
    else if (strong.length === 1) bits.push('يهاجم ' + PIECE_AR[strong[0].captured]);
    else if (targets.length) {
      const best = targets.sort((a, b) => VALUE[b.captured] - VALUE[a.captured])[0];
      bits.push('يضغط على ' + PIECE_AR[best.captured]);
    }
  }
  if (bits.length < 2 && moved && (moved.type === 'n' || moved.type === 'b')) {
    const backRank = moved.color === 'w' ? '1' : '8';
    if (mv.from[1] === backRank) bits.push('يطوّر ' + PIECE_AR[moved.type] + ' نحو المركز');
  }
  if (bits.length < 2 && ['d4', 'e4', 'd5', 'e5'].includes(mv.to)) bits.push('يسيطر على المركز');
  if (bits.length < 2 && c.isCheck()) bits.push('يضغط على الملك');
  if (bits.length === 0) {
    const freedom = c.moves({ square: mv.to, verbose: true }).length;
    bits.push(freedom > 6 ? 'يزيد النشاط والضغط' : 'يحسّن التمركز ويقيّد الخصم');
  }
  return bits.slice(0, 2).join(' و');
}

/** صياغة التقييم للعرض */
export function formatEval(cpWhite, mateWhite) {
  if (mateWhite !== null && mateWhite !== undefined && Math.abs(mateWhite) < 60) {
    const n = Math.abs(mateWhite);
    return (mateWhite > 0 ? 'مات ' : 'مات ضد ') + n;
  }
  const v = (cpWhite || 0) / 100;
  if (Math.abs(v) < 0.05) return '0.0';
  return (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1);
}

/** نسبة الأفضلية للأبيض 0..100 (لعرض شريط التقييم) */
export function whiteShare(cpWhite, mateWhite) {
  if (mateWhite !== null && mateWhite !== undefined && Math.abs(mateWhite) < 60) {
    return mateWhite > 0 ? 100 : 0;
  }
  const cp = Math.max(-1500, Math.min(1500, cpWhite || 0));
  const p = 1 / (1 + Math.pow(10, -cp / 400));
  return Math.max(1, Math.min(99, p * 100));
}

export function describeScore(cpWhite, mateWhite) {
  if (mateWhite !== null && mateWhite !== undefined && Math.abs(mateWhite) < 60) {
    return mateWhite > 0 ? 'الأبيض يملك ماتًا' : 'الأسود يملك ماتًا';
  }
  const v = (cpWhite || 0) / 100;
  if (v > 2.5) return 'تفوّق واضح للأبيض';
  if (v > 0.7) return 'أفضلية للأبيض';
  if (v < -2.5) return 'تفوّق واضح للأسود';
  if (v < -0.7) return 'أفضلية للأسود';
  return 'وضع متكافٍ';
}
