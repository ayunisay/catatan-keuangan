// Helper DOM kecil.
import { digits, fmt } from './format.js';

export const $ = (s) => document.querySelector(s);

/** Buat elemen. String anak selalu jadi textContent (aman dari XSS). */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k);
  return el;
}

/** Input nominal: otomatis pakai titik ribuan saat diketik. */
export function bindMoneyInput(input) {
  input.addEventListener('input', () => {
    const d = digits(input.value);
    input.value = d ? fmt.format(+d) : '';
  });
}

/** Unduh teks/blob sebagai file. */
export function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
