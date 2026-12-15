// Acilis: store sec, oturum yoksa giris ekrani, varsa sync + kabuk.
import { $ } from './util.js';
import { pickStore } from './config.js';
import { createSync } from './sync.js';
import { mountShell, go, flash, modal } from './ui/shell.js';
import { bracketState } from './bracket.js';
import { renderAuth } from './ui/auth.js';
import { remapGamePlayer, remapSetupPlayer } from './game.js';
import { ls, onWriteFail } from './util.js';

// Kuyruk ya da devam eden mac yazilamazsa (depolama dolu) kullaniciya bir kez gorunur uyari.
onWriteFail(() => modal('Kaydedilemedi', 'Telefonun depolama alanı dolu, bu maç kaydedilemiyor. Biraz yer aç ya da internete bağlan.', [{ label: 'Tamam' }]));

let timer = null;
let listening = false;
let onOnline = () => {};
let onVisible = () => {};

async function boot() {
  const store = await pickStore(location, localStorage);
  const session = await store.session();
  const root = $('#app');
  if (timer) { clearInterval(timer); timer = null; }
  if (!session) { renderAuth(root, { store, onDone: boot }); return; }

  const sync = createSync({ store, storage: localStorage, userId: session.userId });
  if (new URLSearchParams(location.search).get('store') === 'memory') window.__bust = { store, sync };
  // Turnuva maci bitince turnuva sekmesine don; final karar verildiyse sampiyon ekrani.
  const onMatchEnd = rec => {
    if (!rec.tournament_id) return;
    const t = sync.data.tournaments.find(x => x.id === rec.tournament_id);
    const champ = t ? bracketState(t, sync.data.matches).champion : null;
    go('tournament', champ !== null ? { champion: { tid: t.id } } : {});
  };
  sync.onRejected(() => flash('!', 'Bu eşleşme başka telefonda bitmiş, maç lig maçı olarak kaydedildi'));
  // Cevrimdisi misafir sunucudaki oyuncuyla birlesince calisan oyun ve kurulum secimleri yeni kimlige gecer.
  // (Oyna ekrani aciksa kendi bellekteki kopyasini ayrica gunceller.)
  sync.onRemap((from, to) => {
    const g = ls.get('bust.game'); if (g) ls.set('bust.game', remapGamePlayer(g, from, to));
    const c = ls.get('bust.setup'); if (c) ls.set('bust.setup', remapSetupPlayer(c, from, to));
  });
  mountShell({ sync, store, session, root, onMatchEnd });

  const flush = () => sync.flush().catch(() => {});
  const refresh = () => sync.refresh();
  refresh().then(flush);
  // Dinleyiciler bir kez kaydolur; boot yeniden calisinca guncel flush/refresh'e baglanir.
  onOnline = () => { flush(); refresh(); };
  onVisible = () => { if (document.visibilityState === 'visible') { flush(); sync.refreshIfStale(); } };
  if (!listening) {
    listening = true;
    window.addEventListener('online', () => onOnline());
    document.addEventListener('visibilitychange', () => onVisible());
  }
  timer = setInterval(flush, 30000);
}

boot();
if ('serviceWorker' in navigator && /^(https:|http:\/\/localhost)/.test(location.href)) {
  // Yeni surum devralinca sayfa bir kez yenilenir; ilk kurulumda (onceden denetleyen yoksa) yenilenmez.
  let hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    if (reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
