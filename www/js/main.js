// App boot: storage, preferences, theme, routes, opened files, the Android back button.
import { h } from './ui/dom.js';
import { Nav } from './ui/nav.js';
import { initOverlays, say, closeTopOverlay } from './ui/widgets.js';
import { Store, IdbBackend, MemoryBackend } from './data/store.js';
import { Prefs, TEXT_SIZES } from './data/prefs.js';
import { plugin, platform, quizNative, b64ToBytes } from './data/native.js';
import { homeScreen } from './screens/home.js';
import { projectScreen } from './screens/project.js';
import { importhubScreen, copypickerScreen } from './screens/importhub.js';
import { workupScreen } from './screens/workup.js';
import { selectScreen } from './screens/select.js';
import { flashScreen } from './screens/flash.js';
import { quizScreen } from './screens/quiz.js';
import { settingsScreen } from './screens/settings.js';
import { receiveProject } from './screens/actions.js';
import { welcome } from './screens/welcome.js';

export const routes = { home: homeScreen, project: projectScreen, newproject: importhubScreen, importhub: importhubScreen, copypicker: copypickerScreen, workup: workupScreen, select: selectScreen, flash: flashScreen, quiz: quizScreen, settings: settingsScreen };

function applyTheme(prefs) {
  const root = document.documentElement; const t = prefs.theme;
  root.dataset.theme = t === 'SYSTEM' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t.toLowerCase();
  root.style.setProperty('--ts', String(TEXT_SIZES[prefs.textSize].scale));
  root.dataset.reduced = prefs.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches ? '1' : '0';
  root.dataset.platform = platform();
}

export async function boot({ backend, storage } = {}) {
  const prefs = new Prefs(storage === undefined ? globalThis.localStorage : storage);
  applyTheme(prefs); prefs.subscribe(() => applyTheme(prefs)); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(prefs));
  try { navigator.storage?.persist?.(); } catch { /* best effort */ }
  const store = await new Store(backend || (globalThis.indexedDB ? new IdbBackend() : new MemoryBackend())).init();
  const appInfo = await (async () => { try { return await plugin('App')?.getInfo?.(); } catch { return null; } })();
  const ctx = { store, prefs, imp: null, version: appInfo?.version || '1.0.0' };
  const root = document.getElementById('app'); const host = h('div', { style: 'position:absolute;inset:0' }); root.append(host); initOverlays(root);
  const nav = new Nav(host, routes, ctx); ctx.nav = nav; window.__app = { ctx, nav };
  nav.go('home', {}, { root: true });
  if (!prefs.welcomed) welcome(ctx);
  addEventListener('pagehide', () => store.flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });
  // Android back button
  const app = plugin('App');
  app?.addListener?.('backButton', () => { if (closeTopOverlay()) return; if (!nav.back()) app.exitApp?.(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTopOverlay(); });
  // project files opened from Messages / Mail / Files
  const openUrl = async (url) => {
    if (!url) return; const n = quizNative();
    try { const r = await n.readUri({ uri: url }); receiveProject(ctx, b64ToBytes(r.data)); } catch (e) { console.error(e); say('That file could not be opened. Nothing was changed.', { ms: 6000 }); }
  };
  app?.addListener?.('appUrlOpen', (e) => openUrl(e.url));
  try { const l = await app?.getLaunchUrl?.(); if (l && l.url) openUrl(l.url); } catch { /* none */ }
  return { ctx, nav };
}
if (typeof document !== 'undefined' && !window.__NO_BOOT__) boot().catch((e) => { console.error(e); document.body.append(h('pre', { style: 'color:#b00;padding:16px;position:fixed;z-index:99;white-space:pre-wrap;background:#fff' }, String((e && e.stack) || e))); });
