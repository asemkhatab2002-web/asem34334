// =====================================================================
//  مخزن المراجع البصرية للمحاكاة (IndexedDB) — فيديو/صورة/نموذج glb/ملف إعدادات JSON
//  تبقى الملفات على جهاز المستخدم فقط ولا تُرفع إلى أي خادم.
// =====================================================================
const DB = 'mishkat-refs', ST = 'refs';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('المتصفح لا يدعم التخزين المحلي للملفات'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(ST, mode); const s = t.objectStore(ST); const out = fn(s); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); }); };

export function kindOf(file) {
  const n = file.name.toLowerCase();
  if (file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(n)) return 'video';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(n)) return 'image';
  if (/\.(glb|gltf)$/.test(n)) return 'model';
  if (/\.json$/.test(n) || file.type === 'application/json') return 'config';
  return null;
}
export const MAX_BYTES = 200 * 1024 * 1024;
export async function add(file, scene) {
  const kind = kindOf(file);
  if (!kind) throw new Error('نوع غير مدعوم: يُقبل فيديو أو صورة أو نموذج glb/gltf أو ملف إعدادات JSON');
  if (file.size > MAX_BYTES) throw new Error('حجم الملف أكبر من ٢٠٠ ميغابايت');
  let config = null;
  if (kind === 'config') { config = parseConfig(await file.text()); }
  const rec = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: file.name, kind, scene, size: file.size, type: file.type, added: Date.now(), blob: kind === 'config' ? null : file, config };
  await tx('readwrite', s => s.put(rec));
  return rec;
}
export const list = async () => { const all = await tx('readonly', s => s.getAll()); return (all || []).sort((a, b) => a.added - b.added); };
export const remove = (id) => tx('readwrite', s => s.delete(id));

/**
 * ملف إعدادات المشهد (JSON) — الصيغة:
 * { "scene": "salah"|"umrah"|"hajj", "cameras": [{ "name": "…", "pos": [x,y,z], "target": [x,y,z] }],
 *   "stages": ["عنوان المرحلة ١", …], "notes": "…" }
 */
export function parseConfig(text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('ملف JSON غير صالح'); }
  const num3 = (v) => Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number' && isFinite(x));
  const cameras = (Array.isArray(j.cameras) ? j.cameras : []).filter(c => c && typeof c.name === 'string' && num3(c.pos) && num3(c.target)).slice(0, 20);
  const stages = (Array.isArray(j.stages) ? j.stages : []).filter(s => typeof s === 'string').slice(0, 60);
  if (!cameras.length && !stages.length && !j.notes) throw new Error('لا يحتوي الملف على cameras أو stages أو notes');
  return { scene: ['salah', 'umrah', 'hajj'].includes(j.scene) ? j.scene : null, cameras, stages, notes: typeof j.notes === 'string' ? j.notes.slice(0, 2000) : '' };
}
