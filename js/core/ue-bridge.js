// =====================================================================
//  جسر Unreal Engine (Pixel Streaming)
//  الموقع ثابت على GitHub Pages فلا يمكنه تشغيل Unreal Engine داخل المتصفح.
//  هذا الجسر يتصل ببث خارجي (Pixel Streaming) إن وُجد:
//   - signalling: عنوان خادم الإشارة (wss://…) — يُفحص بفتح WebSocket وانتظار رسالة «config» أو فتح الاتصال.
//   - player: صفحة مشغّل البث (https://…) — تُعرض داخل إطار بدلاً من عارض الويب.
//  عند الفشل أو انقطاع الاتصال يعود تلقائياً وبأمان إلى عارض الويب ثلاثي الأبعاد المضمّن.
// =====================================================================
import { store } from './util.js';

const KEY = 'ueBridge';
export const defaults = { player: '', signalling: '', autoConnect: false, timeout: 6 };
export const load = () => Object.assign({}, defaults, store.get(KEY, {}));
export const save = (cfg) => store.set(KEY, cfg);

/** التحقق من العناوين — صفحة https لا تقبل ws:// أو http:// (محتوى مختلط) */
export function validate(cfg, pageProto = location.protocol) {
  const errs = [];
  const chk = (u, kinds, label) => {
    if (!u) return;
    let url; try { url = new URL(u); } catch { errs.push(`${label}: عنوان غير صالح`); return; }
    if (!kinds.includes(url.protocol)) errs.push(`${label}: يجب أن يبدأ بـ ${kinds.join(' أو ')}`);
    if (pageProto === 'https:' && (url.protocol === 'ws:' || url.protocol === 'http:') && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname))
      errs.push(`${label}: الموقع يعمل عبر https فلا يسمح المتصفح بـ ${url.protocol}// — استعمل ${url.protocol === 'ws:' ? 'wss' : 'https'}://`);
  };
  chk(cfg.signalling, ['ws:', 'wss:'], 'خادم الإشارة');
  chk(cfg.player, ['http:', 'https:'], 'صفحة المشغّل');
  if (!cfg.player && !cfg.signalling) errs.push('أدخل عنوان صفحة المشغّل أو خادم الإشارة');
  return errs;
}

/** فحص خادم الإشارة: يحل الوعد بـ {ok, ms, msg} */
export function probeSignalling(url, timeoutS = 6) {
  return new Promise((resolve) => {
    if (!url) return resolve({ ok: true, ms: 0, msg: 'لا يوجد خادم إشارة — سيُفحص المشغّل وحده' });
    const t0 = performance.now(); let ws, done = false;
    const end = (r) => { if (done) return; done = true; clearTimeout(tm); try { ws && ws.close(); } catch {} resolve({ ...r, ms: Math.round(performance.now() - t0) }); };
    const tm = setTimeout(() => end({ ok: false, msg: 'انتهت مهلة الاتصال بخادم الإشارة' }), timeoutS * 1000);
    try { ws = new WebSocket(url); } catch (e) { return end({ ok: false, msg: 'تعذّر فتح الاتصال: ' + e.message }); }
    ws.onopen = () => setTimeout(() => end({ ok: true, msg: 'خادم الإشارة متصل' }), 400); // نعطيه فرصة لإرسال config
    ws.onmessage = (e) => { let m = null; try { m = JSON.parse(e.data); } catch {} end({ ok: true, msg: m?.type ? `خادم الإشارة متصل (${m.type})` : 'خادم الإشارة متصل' }); };
    ws.onerror = () => end({ ok: false, msg: 'رفض الخادم الاتصال أو العنوان غير متاح' });
    ws.onclose = (e) => { if (!done) end({ ok: false, msg: `أُغلق الاتصال (رمز ${e.code})` }); };
  });
}

/**
 * يعرض مشغّل البث داخل عنصر host ويعيد كائن تحكم.
 * يقرر الفشل إن لم تُحمَّل الصفحة خلال المهلة؛ ويراقب خادم الإشارة كل ١٥ ثانية لاكتشاف الانقطاع.
 */
export function mountPlayer(host, cfg, { onState } = {}) {
  const frame = document.createElement('iframe');
  frame.className = 'ue-frame';
  frame.allow = 'autoplay; fullscreen; microphone; gamepad; xr-spatial-tracking';
  frame.referrerPolicy = 'no-referrer';
  frame.title = 'بث Unreal Engine';
  let loaded = false, closed = false;
  const tm = setTimeout(() => { if (!loaded && !closed) onState?.('failed', 'لم تُحمَّل صفحة المشغّل خلال المهلة'); }, (cfg.timeout || 6) * 1000 + 2000);
  frame.onload = () => { loaded = true; onState?.('connected', 'البث يعمل'); };
  frame.src = cfg.player;
  host.appendChild(frame);
  let watch = null;
  if (cfg.signalling) watch = setInterval(async () => { const r = await probeSignalling(cfg.signalling, cfg.timeout); if (!r.ok && !closed) onState?.('lost', 'انقطع خادم الإشارة: ' + r.msg); }, 15000);
  return { frame, close() { closed = true; clearTimeout(tm); clearInterval(watch); frame.remove(); } };
}
