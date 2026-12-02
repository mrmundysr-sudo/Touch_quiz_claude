// Inline SVG icons (stroke style). Decorative: always aria-hidden; the button carries the label.
const P = {
  plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', folder: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  deck: '<rect x="4" y="6" width="16" height="12" rx="2.2"/><path d="M7 3.5h10"/>', cards: '<rect x="3.5" y="7" width="13" height="10" rx="2"/><path d="M7.5 4.5h12a1 1 0 0 1 1 1V14"/>',
  quiz: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5M12 16.6v.1"/>',
  box: '<rect x="4" y="5" width="16" height="14" rx="2" stroke-dasharray="3.2 3"/>', undo: '<path d="M9 8H5V4M5 8c2-3 5-4.5 8.5-4 4 .6 6.5 4 6 8s-4 6.5-8 6c-2-.2-3.700-1.200-5-2.700"/>',
  redo: '<path d="M15 8h4V4M19 8c-2-3-5-4.500-8.500-4-4 .6-6.500 4-6 8s4 6.500 8 6c2-.2 3.700-1.200 5-2.700"/>',
  lock: '<rect x="5.500" y="10.500" width="13" height="9.500" rx="2"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>', unlock: '<rect x="5.500" y="10.500" width="13" height="9.500" rx="2"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 6.600-1.600"/>',
  doc: '<path d="M7 3.500h7l4 4v13H7z"/><path d="M14 3.500v4h4M9.500 12.500h5M9.500 16h5"/>', camera: '<path d="M4 8h3l1.500-2.500h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.400"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.600"/><path d="M5 17l4.500-4.500 3 3 2.500-2.500L19 16"/>', globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c2.500 2.600 3.500 5.400 3.500 8.500s-1 5.900-3.500 8.500c-2.500-2.600-3.500-5.400-3.500-8.500s1-5.900 3.500-8.500z"/>',
  text: '<path d="M5 6.500h14M12 6.500V19M9 19h6"/>', copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2"/><path d="M15.500 8.500V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.500a2 2 0 0 0 2 2h2.500"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v6.500a1.500 1.500 0 0 0 1.500 1.500h11a1.500 1.500 0 0 0 1.500-1.500V12"/>', trash: '<path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12h8.400L17 7"/>',
  edit: '<path d="M5 19l.8-3.800L16.500 4.500a1.700 1.700 0 0 1 2.400 0l.6.6a1.700 1.700 0 0 1 0 2.400L8.800 18.200z"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M18.400 5.600l-1.800 1.800M7.400 16.600l-1.800 1.800"/>',
  swap: '<path d="M7 4L3.500 7.500 7 11M3.500 7.500H17M17 13l3.500 3.500L17 20M20.500 16.500H7"/>', eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
  sort: '<path d="M7 5v14M4 16l3 3 3-3M17 19V5M14 8l3-3 3 3"/>', timer: '<circle cx="12" cy="13.500" r="7"/><path d="M12 9.500v4l2.500 1.500M9.500 3.500h5"/>', up: '<path d="M6 14l6-6 6 6"/>', down: '<path d="M6 10l6 6 6-6"/>',
  home: '<path d="M4 11l8-6.500 8 6.500v8.500H4z"/>', info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.800v.1"/>', file: '<path d="M7 3.500h7l4 4v13H7z"/><path d="M14 3.500v4h4"/>', shuffle: '<path d="M4 7h3.500c5 0 4 10 9 10H20M4 17h3.500c1.500 0 2.500-1 3.300-2.300M14 8.300C14.800 7.600 15.700 7 17 7h3M17.500 4l3 3-3 3M17.500 14l3 3-3 3"/>',
};
export function icon(name, size = 24) {
  const s = document.createElement('span'); s.className = 'ic'; s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`; return s;
}
