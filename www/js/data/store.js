// Local storage: IndexedDB on the device (no network, no accounts). The folder tree is one document; every project is its own document.
import * as T from '../engine/tree.js';
import { newProject, clean } from '../engine/model.js';

export class IdbBackend {
  constructor(name = 'touch-quiz') {
    this.dbp = new Promise((res, rej) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  async _s(mode) { return (await this.dbp).transaction('kv', mode).objectStore('kv'); }
  _w(req) { return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); }); }
  async get(k) { return (await this._w((await this._s('readonly')).get(k))) ?? null; }
  async put(k, v) { return this._w((await this._s('readwrite')).put(JSON.parse(JSON.stringify(v)), k)); }
  async del(k) { return this._w((await this._s('readwrite')).delete(k)); }
  async keys() { return this._w((await this._s('readonly')).getAllKeys()); }
}
export class MemoryBackend {
  constructor() { this.m = new Map(); }
  async get(k) { return this.m.has(k) ? JSON.parse(this.m.get(k)) : null; }
  async put(k, v) { this.m.set(k, JSON.stringify(v)); }
  async del(k) { this.m.delete(k); }
  async keys() { return [...this.m.keys()]; }
}

const PK = (id) => `p:${id}`;

export class Store {
  constructor(backend) { this.b = backend; this.tree = T.emptyTree(); this.projects = new Map(); this.subs = new Set(); this.timers = new Map(); this.dirty = new Set(); }
  async init() {
    this.tree = T.repair((await this.b.get('tree')) || T.emptyTree());
    for (const id of Object.keys(this.tree.projects)) {
      const p = await this.b.get(PK(id));
      if (p) this.projects.set(id, p); else delete this.tree.projects[id];
    }
    // projects whose index entry was lost are re-attached at the top level (nothing is ever dropped silently)
    for (const k of await this.b.keys()) if (String(k).startsWith('p:')) {
      const id = String(k).slice(2); if (!this.projects.has(id)) { const p = await this.b.get(k); if (p && p.questions) { this.projects.set(id, p); T.putProject(this.tree, p, T.ROOT); } }
    }
    return this;
  }
  subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  emit() { this.subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); }
  saveTree() { return this.b.put('tree', this.tree); }
  /** Saves a project soon (batched); flush() writes anything pending now. */
  touch(p) {
    p.updatedAt = Date.now(); T.putProject(this.tree, p); this.dirty.add(p.id); this.emit();
    clearTimeout(this.timers.get(p.id)); this.timers.set(p.id, setTimeout(() => this.flush(), 350));
  }
  async flush() {
    const ids = [...this.dirty]; this.dirty.clear();
    for (const id of ids) { const p = this.projects.get(id); if (p) await this.b.put(PK(id), p); }
    await this.saveTree();
  }
  project(id) { return this.projects.get(id) || null; }
  all() { return [...this.projects.values()]; }
  async addProject(p, parentId = T.ROOT) {
    this.projects.set(p.id, p); T.putProject(this.tree, p, parentId); await this.b.put(PK(p.id), p); await this.saveTree(); this.emit(); return p;
  }
  async createProject(title, parentId, questions = []) { const p = newProject(title); p.questions = questions; return this.addProject(p, parentId); }
  async deleteProject(id) { this.projects.delete(id); T.removeProject(this.tree, id); await this.b.del(PK(id)); await this.saveTree(); this.emit(); }
  async renameProject(id, title) { const p = this.project(id); p.title = clean(title, 120) || p.title; this.touch(p); await this.flush(); }
  async moveProject(id, parentId) { T.moveProject(this.tree, id, parentId); await this.saveTree(); this.emit(); }
  async createFolder(name, parentId) { const f = T.createFolder(this.tree, name, parentId); await this.saveTree(); this.emit(); return f; }
  async renameFolder(id, name) { T.renameFolder(this.tree, id, name); await this.saveTree(); this.emit(); }
  async moveFolder(id, parentId) { T.moveFolder(this.tree, id, parentId); await this.saveTree(); this.emit(); }
  async deleteFolder(id) { const gone = T.deleteFolder(this.tree, id); for (const pid of gone) { this.projects.delete(pid); await this.b.del(PK(pid)); } await this.saveTree(); this.emit(); return gone.length; }
  async eraseAll() { for (const k of await this.b.keys()) await this.b.del(k); this.tree = T.emptyTree(); this.projects.clear(); this.emit(); }
}
