// Acilis: store sec, oturum yoksa giris ekrani, varsa sync + kabuk.
import { $ } from './util.js';
import { pickStore } from './config.js';
import { createSync } from './sync.js';
import { mountShell, setRefreshOk, go, flash } from './ui/shell.js';
import { bracketState } from './bracket.js';
import { renderAuth } from './ui/auth.js';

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

  const sync = createSync({ store, storage: localStorage });
  if (new URLSearchParams(location.search).get('store') === 'memory') window.__bust = { store, sync };
  // Turnuva maci bitince turnuva sekmesine don; final karar verildiyse sampiyon ekrani.
  const onMatchEnd = rec => {
    if (!rec.tournament_id) return;
    const t = sync.data.tournaments.find(x => x.id === rec.tournament_id);
    const champ = t ? bracketState(t, sync.data.matches).champion : null;
    go('tournament', champ !== null ? { champion: { tid: t.id } } : {});
  };
  sync.onRejected(() => flash('!', 'Bu eşleşme başka telefonda bitmiş, maç lig maçı olarak kaydedildi'));
  mountShell({ sync, store, session, root, onMatchEnd });

  const flush = () => sync.flush().catch(() => {});
  const refresh = async () => setRefreshOk(await sync.refresh());
  refresh().then(flush);
  // Dinleyiciler bir kez kaydolur; boot yeniden calisinca guncel flush/refresh'e baglanir.
  onOnline = () => { flush(); refresh(); };
  onVisible = () => { if (document.visibilityState === 'visible') flush(); };
  if (!listening) {
    listening = true;
    window.addEventListener('online', () => onOnline());
    document.addEventListener('visibilitychange', () => onVisible());
  }
  timer = setInterval(flush, 30000);
}

boot();
if ('serviceWorker' in navigator && /^(https:|http:\/\/localhost)/.test(location.href)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
