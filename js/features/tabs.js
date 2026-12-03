// Tab Transaksi / Statistik.
import { $ } from '../core/dom.js';
import { ui } from '../core/ui-state.js';
import { render } from '../core/render.js';
import { hideTip } from '../core/tooltip.js';

export function setTab(tab) {
  ui.tab = tab;
  document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  $('#panelList').hidden = tab !== 'list';
  $('#panelStats').hidden = tab !== 'stats';
  hideTip();
  render();
}

document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
