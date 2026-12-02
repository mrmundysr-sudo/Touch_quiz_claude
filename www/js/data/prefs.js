// Small settings kept on the device (localStorage). Nothing identifies the person.
export const THEMES = [['SYSTEM', 'Match my phone'], ['LIGHT', 'Light'], ['DARK', 'Dark'], ['GARDEN', 'Garden'], ['HARVEST', 'Harvest'], ['BERRY', 'Berry']];
export const TEXT_SIZES = { NORMAL: { scale: 1, label: 'Normal' }, LARGE: { scale: 1.15, label: 'Large' }, XLARGE: { scale: 1.3, label: 'Extra large' } };

export class Prefs {
  constructor(storage = globalThis.localStorage) { this.sp = storage; this.subs = new Set(); this.mem = new Map(); }
  subscribe(f) { this.subs.add(f); return () => this.subs.delete(f); }
  _get(k, d) { try { const v = this.sp ? this.sp.getItem('tq_' + k) : this.mem.get(k); return v == null ? d : v; } catch { return d; } }
  _set(k, v) { try { this.sp ? this.sp.setItem('tq_' + k, String(v)) : this.mem.set(k, String(v)); } catch { /* unavailable */ } this.subs.forEach((f) => f()); }
  get theme() { const v = this._get('theme', 'SYSTEM'); return THEMES.some((t) => t[0] === v) ? v : 'SYSTEM'; }
  set theme(v) { this._set('theme', v); }
  get textSize() { const v = this._get('text', 'NORMAL'); return TEXT_SIZES[v] ? v : 'NORMAL'; }
  set textSize(v) { this._set('text', v); }
  get reduceMotion() { return this._get('motion', 'false') === 'true'; }
  set reduceMotion(v) { this._set('motion', v); }
  get haptics() { return this._get('haptics', 'true') === 'true'; }
  set haptics(v) { this._set('haptics', v); }
  get welcomed() { return this._get('welcomed', 'false') === 'true'; }
  set welcomed(v) { this._set('welcomed', v); }
  get cameraExplained() { return this._get('cam', 'false') === 'true'; }
  set cameraExplained(v) { this._set('cam', v); }
  json(k, d) { try { return JSON.parse(this._get(k, 'null')) ?? d; } catch { return d; } }
  setJson(k, v) { this._set(k, JSON.stringify(v)); }
  get quizSettings() { return this.json('quiz', null); }
  set quizSettings(v) { this.setJson('quiz', v); }
  get flashSettings() { return this.json('flash', { shuffle: false, timer: { mode: 'none', seconds: 20 } }); }
  set flashSettings(v) { this.setJson('flash', v); }
}
