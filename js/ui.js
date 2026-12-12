// Small UI helpers: toast, modal, popover menus, slider fill.
import { Slider } from './slider.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

let toastTimer = 0;
export function toast(msg, ms = 1800) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// modal(html, mount) -> Promise resolved with whatever close(value) gets.
export function modal(html, mount) {
  const bg = $('#modal'), box = $('#modal-box');
  box.innerHTML = html; bg.hidden = false;
  return new Promise((resolve) => {
    const close = (v) => { bg.hidden = true; box.innerHTML = ''; bg.onpointerdown = null; resolve(v); };
    bg.onpointerdown = (e) => { if (e.target === bg && !box.dataset.sticky) close(null); };
    box.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => close(b.dataset.close || null)));
    mount?.(box, close);
  });
}

let openMenu = null, openAnchor = null;
export function closeMenus() { if (openMenu) { openMenu.hidden = true; openMenu = null; openAnchor = null; } }
document.addEventListener('pointerdown', (e) => {
  if (openMenu && !openMenu.contains(e.target) && !e.target.closest('[data-menu-anchor]')) closeMenus();
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openMenu) { closeMenus(); e.stopPropagation(); } }, true);

/**
 * items: { label, action, danger, check:boolean, sep:true, header:'text', range:{value,min,max,oninput,onchange} }
 */
export function showMenu(el, items, anchor, place = 'below') {
  // tapping the button of the menu that is open closes it (mouse, touch and Apple Pencil all end in a click)
  if (openMenu === el && anchor && openAnchor === anchor) { closeMenus(); return; }
  closeMenus();
  el.innerHTML = '';
  for (const it of items) {
    if (it.sep) { el.insertAdjacentHTML('beforeend', '<div class="m-sep"></div>'); continue; }
    if (it.header) { const d = document.createElement('div'); d.className = 'm-label'; d.textContent = it.header; el.append(d); continue; }
    if (it.range) {
      const row = document.createElement('div'); row.className = 'm-row';
      new Slider(row, {
        label: it.label, min: it.range.min, max: it.range.max, value: it.range.value, format: it.range.format || ((v) => `${Math.round(v)}%`),
        oninput: it.range.oninput, onchange: it.range.onchange,
      });
      el.append(row); continue;
    }
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem');
    b.textContent = it.label;
    if (it.danger) b.classList.add('danger');
    if (it.check !== undefined) { b.classList.add('check'); if (it.check) b.classList.add('on'); }
    if (it.disabled) b.disabled = true;
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!it.keepOpen) closeMenus(); it.action?.(b); });
    el.append(b);
  }
  el.setAttribute('role', 'menu');
  el.hidden = false; openMenu = el; openAnchor = anchor || null;
  // a menu living inside a screen that isn't shown (e.g. the editor's menu used from the gallery) would open at 0×0:
  // move it to the document so it is always visible
  if (!el.getClientRects().length) document.body.append(el);
  el.style.maxHeight = `${innerHeight - 16}px`;
  if (anchor) {
    const r = anchor.getBoundingClientRect(), mw = el.offsetWidth, mh = Math.min(el.offsetHeight, innerHeight - 16);
    let x = place === 'left' ? r.left - mw - 8 : r.right - mw;
    let y = place === 'left' ? r.top : place === 'above' ? r.top - mh - 8 : r.bottom + 8;
    x = Math.max(8, Math.min(innerWidth - mw - 8, x)); y = Math.max(8, Math.min(innerHeight - mh - 8, y));
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, right: 'auto', transform: 'none' });
  }
}

export function fillRange(inp) {
  const p = ((inp.value - inp.min) / (inp.max - inp.min)) * 100;
  inp.style.setProperty('--p', `${p}%`);
}

export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function relTime(t) {
  const d = new Date(t), now = new Date(), day = 864e5;
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Today, ${time}`;
  if (d.toDateString() === new Date(now - day).toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
