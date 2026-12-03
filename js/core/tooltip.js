// Tooltip yang mengikuti pointer (dipakai grafik statistik).
import { $ } from './dom.js';

const tip = $('#tip');

export function showTip(content, x, y) {
  tip.replaceChildren(...content);
  tip.hidden = false;
  moveTip(x, y);
}

export function moveTip(x, y) {
  if (tip.hidden) return;
  const r = tip.getBoundingClientRect();
  let left = x + 14;
  let top = y - r.height - 12;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top < 8) top = y + 18;
  tip.style.left = Math.max(8, left) + 'px';
  tip.style.top = top + 'px';
}

export function hideTip() {
  tip.hidden = true;
}
