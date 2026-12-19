// =====================================================================
//  محرك التسميع الصوتي المشترك (اختبار الحفظ + التسميع داخل المصحف)
//  - تطبيع عربي دقيق: حذف التشكيل وعلامات الوقف والرموز، وتوحيد الألف والهمزات
//    والألف المقصورة والتاء المربوطة، وصور الرسم العثماني (الألف الخنجرية، الصلوة…).
//  - مطابقة مرنة: تكلفة أقل للحروف المتقاربة صوتياً، تسامح بطول الكلمة، دمج كلمتين،
//    وقبول «الإبدال الصوتي» حين تتأكد الكلمة التالية (فلا تُتجاهل كلمة قُرئت صحيحة).
//  - التعرّف: اختيار أفضل البدائل (maxAlternatives) لكل مقطع، وإزالة تكرار النتائج
//    التراكمية في أندرويد، والاستمرار عبر انقطاع الجلسات، وعدم فتح الميكروفون مرتين.
// =====================================================================
import { normAr } from './util.js';

export const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

// ---------- التطبيع ----------
const STOP_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u0640]/g;
export const normWord = (w) => normAr(String(w).replace(STOP_MARKS, '')).replace(/[ءآ]/g, '').replace(/\s+/g, '');
export const normText = (txt) => normAr(String(txt)).split(' ').map(w => w.replace(/[ءآ]/g, '')).filter(Boolean);

const NEAR = ['سصث', 'زذظ', 'ضظد', 'تط', 'هحة', 'اعءأإآ', 'قكغ', 'يى'].map(x => new Set(x));
const GRP = new Map(); NEAR.forEach((g, gi) => g.forEach(c => GRP.set(c, (GRP.get(c) || 0) | (1 << gi))));
const subCost = (x, y) => x === y ? 0 : ((GRP.get(x) || 0) & (GRP.get(y) || 0)) ? 0.5 : 1;
// حذف/زيادة حروف المد (ا و ي) أخف: التعرّف الصوتي يختلف فيها كثيراً («الرحمان/الرحمن»، «ملك/مالك»)
const indel = (c) => 'اوي'.includes(c) ? 0.5 : 1;
const _r0 = new Float32Array(64), _r1 = new Float32Array(64);
export function lev(a, b) {
  if (Math.abs(a.length - b.length) > 4) return 9;
  if (a.length > 60 || b.length > 60) return 9;
  let p = _r0, c = _r1;
  p[0] = 0; for (let j = 1; j <= b.length; j++) p[j] = p[j - 1] + indel(b[j - 1]);
  for (let i = 1; i <= a.length; i++) {
    const ai = a[i - 1], da = indel(ai); c[0] = p[0] + da;
    for (let j = 1; j <= b.length; j++) {
      const bj = b[j - 1];
      c[j] = Math.min(p[j] + da, c[j - 1] + indel(bj), p[j - 1] + subCost(ai, bj));
    }
    const t = p; p = c; c = t;
  }
  return p[b.length];
}
const RASM = [[/صلوه/g, 'صلاه'], [/زكوه/g, 'زكاه'], [/حيوه/g, 'حياه'], [/نجوه/g, 'نجاه'], [/مشكوه/g, 'مشكاه'], [/منوه/g, 'مناه'], [/غدوه/g, 'غداه'], [/ربوا/g, 'ربا']];
/** الصور المقبولة للكلمة العثمانية */
export function forms(uthWord) {
  const base = String(uthWord).replace(/\u06E5|\u06E6/g, '');
  const out = new Set();
  for (const v of [base, base.replace(/\u0670/g, 'ا')]) {
    const n = normWord(v); out.add(n);
    let m = n; for (const [re, to] of RASM) m = m.replace(re, to); out.add(m);
    out.add(n.replace(/اا/g, 'ا'));
    out.add(n.replace(/^((?:و|ف|ب|ك)?)ال(?!ل)/, '$1الل')); // «ٱلَّيۡل/ٱلَّٰتِي» تُكتب بلام واحدة وتُقرأ «الليل/اللاتي»
    out.add(n + 'ا');                                      // «فَآءُو» ← «فاءوا»
    out.add(n.replace(/^((?:و|ف)?)س(?=ل)/, '$1اسا'));       // «وَسۡـَٔلُواْ» ← «واسألوا»
  }
  return [...out].filter(Boolean);
}
const strip = (w) => w.replace(/^(و|ف)(?=...)/, '').replace(/^(ب|ل|ك)(?=ال..)/, '').replace(/^ال(?=..)/, '').replace(/^لل(?=..)/, '');
// التسامح: فرق صوتي/مدّي خفيف في الكلمات القصيرة، وحرف كامل في الطويلة فقط (حتى لا تُقبل «عليم» مكان «حليم»)
const tol = (len) => len >= 9 ? 1.5 : len >= 7 ? 1 : len >= 2 ? 0.5 : 0;
const stripCache = new WeakMap();
const stripped = (fs) => { let v = stripCache.get(fs); if (!v) { v = fs.map(strip); stripCache.set(fs, v); } return v; };
export function same(h, fs) {
  const sh = strip(h), sf = stripped(fs);
  for (let k = 0; k < fs.length; k++) {
    if (h === fs[k] || sh === sf[k]) return true;
    const b = sf[k];
    if (Math.abs(sh.length - b.length) > 2) continue; // التسامح لا يتجاوز حرفين
    if (lev(sh, b) <= tol(Math.min(sh.length, b.length))) return true;
  }
  return false;
}

/**
 * مطابقة تسلسلية كاملة (برمجة ديناميكية) بين الكلمات المسموعة والكلمات المتوقعة.
 * تختار أقل تكلفة لمحاذاة كل الكلام المسموع مع بداية النص (لا تُسقط كلمة قُرئت صحيحة):
 *   تطابق = ٠ ، دمج كلمتين مسموعتين في كلمة / كلمة مسموعة لكلمتين = ٠
 *   كلمة زائدة أو مكررة من القارئ = ٠٫٦ (تُهمل ولا تُحسب خطأ)
 *   إبدال كلمة = ١ (خطأ) ، تجاوز كلمة متوقعة = ١ (خطأ) — ولا يُحكم بهما إلا إذا تأكّدا بتطابق بعدهما
 * @returns {{marks: (1|-1|undefined)[], ptr: number}}
 */
export function align(exp, heard, strict = true, memo = new Map()) {
  const n = heard.length, m = exp.length;
  if (!n || !m) return { marks: [], ptr: 0 };
  // ذاكرة مطابقة لكل كلمة مسموعة فريدة × كل كلمة متوقعة (−١ = لم تُحسب بعد)
  const lens = exp.map(fs => { let a = 99, b = 0; for (const f of fs) { a = Math.min(a, f.length); b = Math.max(b, f.length); } return [a, b]; });
  const near = (len, j) => len >= lens[j][0] - 4 && len <= lens[j][1] + 4;
  const eq = (h, j) => {
    let row = memo.get(h); if (!row) { row = new Int8Array(m).fill(-1); memo.set(h, row); }
    if (row[j] < 0) row[j] = near(h.length, j) && same(h, exp[j]) ? 1 : 0;
    return row[j] === 1;
  };
  const mergeEq = (h2, j) => near(h2.length, j) && eq(h2, j);
  const pairs = [];
  const pairEq = (h, j) => {
    if (h.length < 4 || h.length < lens[j][0] + lens[j + 1][0] - 2 || h.length > lens[j][1] + lens[j + 1][1] + 2) return false;
    const key = '\u0002' + h; let row = memo.get(key); if (!row) { row = new Int8Array(m).fill(-1); memo.set(key, row); }
    if (row[j] < 0) row[j] = same(h, pairs[j] || (pairs[j] = exp[j].flatMap(a => exp[j + 1].map(b => a + b)))) ? 1 : 0;
    return row[j] === 1;
  };
  const INS = 0.6, SUB = 1, DEL = 1, INF = 1e9, BAND = 45;
  // D[i][j]: أقل تكلفة لمحاذاة أول i كلمة مسموعة مع أول j كلمة متوقعة — نطاق متكيّف حول أفضل موضع في الصف السابق
  const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(INF));
  const B = Array.from({ length: n + 1 }, () => new Int8Array(m + 1));
  D[0][0] = 0;
  for (let j = 1; j <= m; j++) { D[0][j] = D[0][j - 1] + DEL; B[0][j] = 3; }
  let center = 0;
  for (let i = 1; i <= n; i++) {
    const h = heard[i - 1], h2 = i >= 2 ? heard[i - 2] + h : null;
    D[i][0] = D[i - 1][0] + INS; B[i][0] = 2;
    const j1 = Math.max(1, center - BAND), j2 = Math.min(m, center + BAND + 2);
    let bestJ = 0, bestV = D[i][0];
    for (let j = j1; j <= j2; j++) {
      let best = D[i - 1][j] + INS, bk = 2;                                   // كلمة زائدة/مكررة
      const del = D[i][j - 1] + DEL; if (del < best) { best = del; bk = 3; } // تجاوز كلمة متوقعة
      const prev = D[i - 1][j - 1];
      if (prev < INF) {
        const mt = eq(h, j - 1);
        const diag = prev + (mt ? 0 : SUB);
        if (diag < best || (mt && diag <= best)) { best = diag; bk = mt ? 1 : 4; }
        if (!mt) {
          if (h2 && D[i - 2][j - 1] < best && mergeEq(h2, j - 1)) { best = D[i - 2][j - 1]; bk = 5; }                 // كلمتان مسموعتان = كلمة
          if (j >= 2 && D[i - 1][j - 2] < best && pairEq(h, j - 2)) { best = D[i - 1][j - 2]; bk = 6; }               // كلمة مسموعة = كلمتان
        }
      }
      D[i][j] = best; B[i][j] = bk;
      if (best <= bestV + 1e-9) { bestV = best; bestJ = j; }
    }
    center = bestJ;
  }
  // نهاية حرّة في النص المتوقع: القارئ لم يُكمل بعد. نختار آخر موضع بلغه بأقل تكلفة (ونفضّل الأبعد عند التساوي)
  let jEnd = 0, bc = D[n][0]; // eslint-disable-line prefer-const
  for (let j = 1; j <= m; j++) if (D[n][j] <= bc + 1e-9) { bc = D[n][j]; jEnd = j; }
  // تتبّع المسار
  const marks = []; let i = n, j = jEnd; const ops = [];
  while (i > 0 || j > 0) {
    const bk = B[i][j];
    if (bk === 1) { ops.push([j - 1, 1]); i--; j--; }
    else if (bk === 4) { ops.push([j - 1, -1]); i--; j--; }
    else if (bk === 2) i--;
    else if (bk === 3) { ops.push([j - 1, -1]); j--; }
    else if (bk === 5) { ops.push([j - 1, 1]); i -= 2; j--; }
    else if (bk === 6) { ops.push([j - 1, 1], [j - 2, 1]); i--; j -= 2; }
    else break;
  }
  for (const [k, v] of ops) marks[k] = v;
  // آخر كلمة في المقطع قُرئت بغيرها (انتهى الكلام المسموع وبقيت كلمة واحدة لم تطابق)
  if (strict && jEnd === m - 1 && B[n][jEnd] === 2 && heard[n - 1].length > 1) { marks[m - 1] = -1; jEnd = m; }
  // لا يُحكم بخطأ في آخر الموضع ما لم يتأكد بتطابق بعده (القارئ قد يكون في منتصف الكلمة)
  let lastOk = -1; for (let k = jEnd - 1; k >= 0; k--) if (marks[k] === 1) { lastOk = k; break; }
  const isLastWord = jEnd === m && marks[m - 1] === -1;
  for (let k = lastOk + 1; k < jEnd; k++) if (marks[k] === -1 && !(strict && isLastWord && k === m - 1)) marks[k] = undefined;
  const ptr = marks[jEnd - 1] === undefined ? lastOk + 1 : jEnd;
  return { marks, ptr };
}

// ---------- صوت «طق» عند الخطأ ----------
let actx = null;
export function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume?.(); } catch {} }
export function tick() {
  try {
    unlockAudio(); if (!actx) return;
    const t0 = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(1500, t0); o.frequency.exponentialRampToValueAtTime(500, t0 + .05);
    g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.4, t0 + .004); g.gain.exponentialRampToValueAtTime(.0001, t0 + .07);
    o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + .08);
  } catch {}
  try { navigator.vibrate?.(40); } catch {}
}

/**
 * مستمع تسميع لنص محدد.
 * @param {string[]} words كلمات النص العثماني بالترتيب
 * @param {object} cb { onUpdate({marks, ptr, errors:Set, interim}), onNewError(i), onDone(), onState(listening, msg) }
 */
export function createReciter(words, cb = {}) {
  const exp = words.map(forms);
  const memo = new Map(); // ذاكرة مطابقة دائمة لهذا النص (تسرّع التحديث مع كل نتيجة)
  const errors = new Set();
  let recog = null, listening = false, sessions = [], curFinal = '', lastPtr = 0, doneFired = false;
  const bestAlt = (res, contextWords) => {
    // اختيار البديل الذي يحوي أكثر كلمات متوقعة قرب الموضع الحالي
    let best = res[0].transcript, score = -1;
    const win = new Set(exp.slice(Math.max(0, lastPtr - 2), lastPtr + 40).flat().map(strip));
    for (let k = 0; k < res.length; k++) {
      const ws = normText(res[k].transcript); let s = 0;
      for (const w of ws) if (win.has(strip(w)) || [...win].some(f => lev(strip(w), f) <= 1 && f.length > 3)) s++;
      s += (res[k].confidence || 0) * .5;
      if (s > score) { score = s; best = res[k].transcript; }
    }
    void contextWords; return best;
  };
  function update(interim) {
    const finalText = [...sessions, curFinal].join(' ');
    const fin = align(exp, normText(finalText), true, memo);
    const all = align(exp, normText(finalText + ' ' + interim), false, memo);
    fin.marks.forEach((m, i) => { if (m === -1 && !errors.has(i)) { errors.add(i); cb.onNewError?.(i); } });
    const marks = [];
    for (let i = 0; i < exp.length; i++) marks[i] = errors.has(i) ? -1 : (all.marks[i] === 1 || fin.marks[i] === 1 ? 1 : undefined);
    lastPtr = Math.max(lastPtr, fin.ptr, all.ptr);
    cb.onUpdate?.({ marks, ptr: lastPtr, errors, interim });
    if (!doneFired && (fin.ptr >= exp.length || (all.ptr >= exp.length && !interim.trim()))) { doneFired = true; stop(); cb.onDone?.(); }
  }
  function begin() {
    recog = new SR();
    recog.lang = 'ar-SA'; recog.continuous = true; recog.interimResults = true; recog.maxAlternatives = 5;
    recog.onresult = (e) => {
      const finals = []; let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        const tr = (r.isFinal ? bestAlt(r) : r[0].transcript).trim();
        if (r.isFinal) finals.push(tr); else interim += ' ' + tr;
      }
      // أندرويد: النتيجة النهائية قد تكون تراكمية (تحوي ما قبلها) — نُبقي الأطول
      const ded = [];
      for (const f of finals) { const l = ded[ded.length - 1]; const nf = normAr(f), nl = l && normAr(l); if (l && nf.startsWith(nl)) ded[ded.length - 1] = f; else if (!l || !nl.startsWith(nf)) ded.push(f); }
      curFinal = ded.join(' ');
      const lastF = ded[ded.length - 1];
      if (lastF && normAr(interim).startsWith(normAr(lastF))) interim = interim.trim().slice(lastF.length);
      update(interim);
    };
    recog.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { cb.onState?.(false, 'اسمح بالوصول إلى الميكروفون من إعدادات المتصفح'); stop(); }
      else if (e.error === 'network') cb.onState?.(listening, 'التعرّف على الكلام يحتاج اتصالاً بالإنترنت');
    };
    recog.onend = () => {
      if (curFinal) { sessions.push(curFinal); curFinal = ''; }
      if (listening) setTimeout(() => { if (listening) try { begin(); } catch {} }, 150); // المتصفح ينهي الجلسة بعد الصمت؛ نستأنف
    };
    try { recog.start(); } catch {}
  }
  function start() {
    if (!SR) return false;
    unlockAudio();
    listening = true; doneFired = false;
    cb.onState?.(true, 'أستمع… اتلُ الآن');
    begin();
    return true;
  }
  function stop() {
    if (!listening) return;
    listening = false;
    try { recog?.stop(); } catch {}
    cb.onState?.(false, 'توقف الاستماع');
  }
  function reset() { sessions = []; curFinal = ''; lastPtr = 0; errors.clear(); doneFired = false; }
  return { start, stop, reset, get listening() { return listening; }, errors, exp, align: (txt) => align(exp, normText(txt), true, memo) };
}
