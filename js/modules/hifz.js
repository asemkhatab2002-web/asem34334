// =====================================================================
//  الحفظ والتسميع — خانة واحدة داخل «القرآن الكريم» تجمع:
//   ١) التسميع داخل المصحف (صفحة المصحف نفسها مخفية، وتظهر الكلمات بتلاوتك)
//   ٢) اختبار الحفظ (أسئلة من نطاق أجزاء تختاره)
//  محرك التعرّف والمطابقة مشترك: js/core/recite.js
// =====================================================================
import { $, $$, esc, arNum, store, Q } from '../core/util.js';
import { SR } from '../core/recite.js';

export async function mount(view, ctx = {}) {
  const meta = await Q.meta();
  let tab = ctx.arg === 'test' ? 'test' : (ctx.arg === 'tasmee' ? 'tasmee' : store.get('hifzTab', 'tasmee'));
  view.innerHTML = `
  <div class="page-head"><h1>الحفظ والتسميع</h1><p>سمّع حفظك على صفحة المصحف نفسها، أو اختبر نفسك بأسئلة من الأجزاء التي تختارها — بمحرك واحد لمطابقة التلاوة وعدّ الأخطاء.</p></div>
  ${SR ? '' : `<div class="warn hz-nosr"><b>متصفحك لا يدعم التعرّف على الكلام.</b> يعمل التسميع الصوتي في Chrome وEdge (وفي Safari الحديث بشرط تفعيل الإملاء). يمكنك الآن استعمال <b>التقييم الذاتي</b>: تُخفى الآيات، ثم تكشفها بعد تلاوتك وتحدد بنفسك هل أصبت.</div>`}
  <div class="seg hz-tabs" role="tablist"><button role="tab" data-t="tasmee">🎙 التسميع في المصحف</button><button role="tab" data-t="test">◉ اختبار الحفظ</button></div>
  <div id="hzBody"></div>`;
  let cleanup = null;
  async function show() {
    store.set('hifzTab', tab);
    $$('.hz-tabs [data-t]', view).forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.setAttribute('aria-selected', String(b.dataset.t === tab)); });
    if (typeof cleanup === 'function') { try { cleanup(); } catch {} cleanup = null; }
    const body = $('#hzBody', view);
    if (tab === 'test') {
      body.className = 'hz-sub';
      const mod = await import('./test.js');
      cleanup = await mod.mount(body, ctx);
      return;
    }
    body.className = 'hz-sub';
    const last = store.get('lastPage', 1);
    const juzStart = meta.juz.map(j => j[2]);
    body.innerHTML = `
      <section class="card hz-card">
        <h2>التسميع داخل المصحف</h2>
        <ol class="hz-steps">
          <li>اختر من أين تبدأ، ثم اضغط «ابدأ التسميع» فيُفتح المصحف بكامل الشاشة والصفحة مخفية.</li>
          <li>اضغط الزر الأخضر واتلُ من حفظك: كل كلمة تقرؤها صحيحة تظهر في مكانها، والخطأ يُلوَّن بالأحمر مع صوت «طق» خفيف.</li>
          <li>👁 يكشف النص مؤقتاً، و‹ › للتنقل آيةً آية، و«أخطاء» لقائمة أخطائك مع الانتقال إليها. وتنتقل الصفحة تلقائياً عند إتمامها.</li>
        </ol>
        <div class="hz-grid">
          <label class="field">السورة<select id="hzS">${meta.surahs.map(s => `<option value="${s.page}">${arNum(s.n)}. ${esc(s.ar)}</option>`).join('')}</select></label>
          <label class="field">الجزء<select id="hzJ"><option value="">—</option>${juzStart.map((p, i) => `<option value="${p}">الجزء ${arNum(i + 1)}</option>`).join('')}</select></label>
          <label class="field">الصفحة<input type="number" id="hzP" min="1" max="604" value="${last}"></label>
        </div>
        <div class="row hz-go">
          <button class="btn primary" id="hzGo" ${SR ? '' : 'disabled'}>🎙 ابدأ التسميع من الصفحة ${'<b id="hzPl">' + arNum(last) + '</b>'}</button>
          <button class="btn" id="hzLast">متابعة من آخر صفحة (${arNum(last)})</button>
        </div>
        ${SR ? '' : '<p class="small muted">التسميع الصوتي غير متاح في هذا المتصفح؛ استعمل تبويب «اختبار الحفظ» بالتقييم الذاتي.</p>'}
      </section>`;
    const setP = (p) => { $('#hzP', body).value = p; $('#hzPl', body).textContent = arNum(p); };
    $('#hzS', body).onchange = (e) => setP(+e.target.value);
    $('#hzJ', body).onchange = (e) => { if (e.target.value) setP(+e.target.value); };
    $('#hzP', body).oninput = (e) => { const p = Math.min(604, Math.max(1, +e.target.value || 1)); $('#hzPl', body).textContent = arNum(p); };
    $('#hzGo', body).onclick = () => { const p = Math.min(604, Math.max(1, +$('#hzP', body).value || 1)); location.hash = `#mushaf-recite-p${p}`; };
    $('#hzLast', body).onclick = () => { location.hash = SR ? `#mushaf-recite-p${last}` : `#mushaf-p${last}`; };
  }
  view.addEventListener('click', (e) => { const b = e.target.closest('.hz-tabs [data-t]'); if (b && b.dataset.t !== tab) { tab = b.dataset.t; show(); } });
  await show();
  return () => { if (typeof cleanup === 'function') try { cleanup(); } catch {} };
}
