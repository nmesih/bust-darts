// Kabuk: ust durum cizgisi, alt sekme cubugu, modal ve flash. Sekme -> ekran eslemesi TABS'ta tek yerde.
import { $, esc } from '../util.js';
import { renderPlay } from './play.js';
import { renderTable } from './table.js';
import { renderMe } from './me.js';
import { renderTournament } from './tournament.js';
import { statusTexts } from '../status.js';

// Sonraki gorevler ilgili satiri kendi render fonksiyonuyla degistirir.
const TABS = {
  play: { label: 'Oyna', render: renderPlay },
  table: { label: 'Tablo', render: renderTable },
  tournament: { label: 'Turnuva', render: renderTournament },
  me: { label: 'Ben', render: renderMe },
};

let mFns = [];
export function modal(title, text, btns) {
  $('#mt').textContent = title; $('#mp').textContent = text; mFns = btns.map(b => b.fn);
  $('#mbs').innerHTML = btns.map((b, i) => `<button data-mi="${i}" class="${b.cls || ''}">${esc(b.label)}</button>`).join('');
  $('#modal').hidden = false;
}
document.addEventListener('click', e => {
  if (!e.target.closest('#modal')) return;
  const b = e.target.closest('[data-mi]');
  if (b || e.target.id === 'modal') { $('#modal').hidden = true; if (b) { const f = mFns[+b.dataset.mi]; f && f(); } }
});

export function flash(a, b) {
  const f = $('#flash');
  f.innerHTML = `<div><b class="num">${a}</b><span>${esc(b)}</span></div>`;
  f.classList.remove('show'); void f.offsetWidth; f.classList.add('show');
}

let cur = null;
let netBound = false; // { sync, store, session, root, tab, dispose }

export function mountShell({ sync, store, session, root = $('#app'), onMatchEnd }) {
  if (cur && cur.unsub) cur.unsub();
  root.innerHTML = '<div id="status" class="status" role="status" hidden></div><main id="view" class="view"></main>'
    + `<nav id="tabs" class="tabs" aria-label="Bölümler">${Object.entries(TABS).map(([k, t]) => `<button data-tab="${k}">${t.label}</button>`).join('')}</nav>`;
  cur = { sync, store, session, root, onMatchEnd, tab: null, dispose: null };
  cur.unsub = sync.onChange(updateStatus);
  root.querySelector('#tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (b) go(b.dataset.tab);
  });
  if (!netBound) {
    netBound = true;
    window.addEventListener('online', () => updateStatus());
    window.addEventListener('offline', () => updateStatus());
  }
  // Gonderilemeyen mac varsa durum cizgisine dokununca ayrinti gorulur, onaylayinca temizlenir.
  root.querySelector('#status').addEventListener('click', () => {
    if (!sync.failedCount()) return;
    modal('Gönderilemeyen maçlar', `${sync.failedCount()} maç sunucu tarafından kabul edilmedi ve gönderilemedi. Bu maçlar ligde görünmez.`,
      [{ label: 'Tamam', fn: () => sync.clearFailed() }]);
  });
  updateStatus();
  go('play');
  return { go, updateStatus };
}

export function updateStatus() {
  if (!cur) return;
  const el = cur.root.querySelector('#status');
  const texts = statusTexts({
    online: navigator.onLine, pending: cur.sync.pending(), failed: cur.sync.failedCount(),
    refreshOk: cur.sync.state.refreshOk, fetchedAt: cur.sync.data.fetchedAt,
  });
  el.textContent = texts.join(' · ');
  el.dataset.has = texts.length ? '1' : '';
  applyChrome();
}

// Maç ekranında sekme ve durum cizgisi gizli, ayrilan yer tus takimina kalir.
let chromeHidden = false;
function applyChrome() {
  if (!cur) return;
  const status = cur.root.querySelector('#status');
  status.hidden = chromeHidden || !status.dataset.has;
  cur.root.querySelector('#tabs').hidden = chromeHidden;
}
export function setChromeHidden(hidden) { chromeHidden = !!hidden; applyChrome(); }

export function go(tab, params) {
  if (!cur || !TABS[tab]) return;
  if (cur.dispose) { cur.dispose(); cur.dispose = null; }
  // Yeni eleman: onceki ekranin dinleyicileri onunla birlikte gider.
  const old = cur.root.querySelector('#view');
  const view = old.cloneNode(false);
  old.replaceWith(view);
  cur.tab = tab;
  setChromeHidden(false);
  if (tab === 'table' || tab === 'me') cur.sync.refreshIfStale();
  for (const b of cur.root.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  const ctx = { sync: cur.sync, store: cur.store, session: cur.session, params: params || {}, go, modal, flash, setChromeHidden, onMatchEnd: cur.onMatchEnd };
  const d = TABS[tab].render(view, ctx);
  cur.dispose = typeof d === 'function' ? d : null;
}
