// Notifikasi kecil di bawah layar, opsional dengan tombol aksi (mis. BATAL).
import { $, h } from './dom.js';

let timer;

export function toast(msg, action) {
  const t = $('#toast');
  t.replaceChildren(h('span', null, msg));
  if (action) {
    t.append(h('button', { type: 'button', onclick: () => { action.fn(); hideToast(); } }, action.label));
  }
  t.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(hideToast, action ? 5000 : 2200);
}

export function hideToast() {
  $('#toast').hidden = true;
}
