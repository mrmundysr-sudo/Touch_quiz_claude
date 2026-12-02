// Random ids. crypto.randomUUID where it exists (every supported WebView), a Math.random fallback for old test runners.
export function newId() {
  const c = globalThis.crypto;
  if (c && c.randomUUID) return c.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
