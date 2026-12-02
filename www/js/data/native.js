// Access to the native bridge (Capacitor). In a plain browser every function degrades gracefully (returns null / falls back).
export const cap = () => globalThis.Capacitor;
export const isNative = () => !!cap()?.isNativePlatform?.();
export const platform = () => (cap()?.getPlatform?.() || 'web');
export function plugin(name) {
  const c = cap(); if (!c) return null;
  try { if (c.isPluginAvailable && !c.isPluginAvailable(name)) return null; return c.Plugins?.[name] ?? c.registerPlugin?.(name) ?? null; } catch { return null; }
}
/** The on-device reader: text recognition, PDF page drawing, temp cleanup, reading opened files. */
export const quizNative = () => globalThis.__QUIZ_NATIVE__ || plugin('TouchQuizNative');

export const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export function bytesToB64(bytes) { let s = ''; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(s); }
export const blobToB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
export const b64ToBlob = (b64, type) => new Blob([b64ToBytes(b64)], { type });

/** Hands a file to the system share sheet (text, email, Messages, Files, ...). Falls back to a download in a browser. */
export async function shareFile(name, text, mime, title) {
  const fs = plugin('Filesystem'), share = plugin('Share');
  if (fs && share) {
    const w = await fs.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    try { await share.share({ title, files: [w.uri], dialogTitle: title }); return 'shared'; }
    catch (e) { if (/cancel/i.test(String(e && e.message))) return 'cancelled'; throw e; }
    finally { try { await fs.deleteFile({ path: name, directory: 'CACHE' }); } catch { /* best effort */ } }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return 'downloaded';
}
export function pickFile({ accept, multiple = false, capture = null } = {}) {
  return new Promise((resolve) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept || ''; i.multiple = multiple; if (capture) i.capture = capture;
    i.style.cssText = 'position:fixed;left:-9999px'; document.body.append(i);
    let done = false; const fin = (v) => { if (done) return; done = true; i.remove(); resolve(v); };
    i.addEventListener('change', () => fin(multiple ? [...i.files] : i.files[0] || null));
    i.addEventListener('cancel', () => fin(multiple ? [] : null));
    i.click();
  });
}
export const haptic = async (kind = 'light') => { try { const h = plugin('Haptics'); if (!h) return; if (kind === 'ok') await h.notification({ type: 'SUCCESS' }); else if (kind === 'bad') await h.notification({ type: 'ERROR' }); else await h.impact({ style: 'LIGHT' }); } catch { /* none */ } };
