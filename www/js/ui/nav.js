// A small route stack. Screens are functions (params, ctx, nav) -> { el, destroy?(), onResume?() }.
import { h } from './dom.js';

export class Nav {
  constructor(host, routes, ctx) { this.host = host; this.routes = routes; this.ctx = ctx; this.stack = []; this.cur = null; this.guards = []; }
  get current() { return this.stack[this.stack.length - 1] || null; }
  get depth() { return this.stack.length; }
  _show(dir) {
    const entry = this.current, factory = this.routes[entry.name]; if (!factory) throw new Error('No route ' + entry.name);
    const old = this.cur; const screen = factory(entry.params || {}, this.ctx, this);
    const wrap = h('div', { class: 'screen ' + (dir > 0 ? 'enter-fwd' : 'enter-back'), 'data-route': entry.name }, screen.el);
    this.host.append(wrap); this.cur = { wrap, screen };
    if (old) { const drop = () => { try { old.screen.destroy && old.screen.destroy(); } catch (e) { console.error(e); } old.wrap.remove(); }; document.documentElement.dataset.reduced === '1' ? drop() : (old.wrap.classList.add('leave'), setTimeout(drop, 180)); }
    document.dispatchEvent(new CustomEvent('route', { detail: entry }));
  }
  go(name, params = {}, { replace = false, root = false } = {}) {
    const e = { name, params };
    if (root) this.stack = [e]; else if (replace) this.stack[this.stack.length - 1] = e; else this.stack.push(e);
    this._show(1);
  }
  /** Back one screen; false when already at the first (the caller may then leave the app). */
  back() {
    for (const g of this.guards) if (g() === false) return true;
    if (this.stack.length > 1) { this.stack.pop(); this._show(-1); return true; } return false;
  }
  popTo(name, params) { while (this.stack.length > 1 && this.current.name !== name) this.stack.pop(); if (params) this.current.params = params; this._show(-1); }
  /** Re-creates the current screen (after the data under it changed). */
  refresh() { if (this.current) { this._show(0); } }
}
