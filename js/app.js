// Acilis: store sec, oturum yoksa giris ekrani, varsa sync + kabuk.
import { $ } from './util.js';
import { pickStore } from './config.js';
import { createSync } from './sync.js';
import { mountShell, setRefreshOk } from './ui/shell.js';
import { renderAuth } from './ui/auth.js';

let timer = null;

async function boot() {
  const store = await pickStore(location, localStorage);
  const session = await store.session();
  const root = $('#app');
  if (timer) { clearInterval(timer); timer = null; }
  if (!session) { renderAuth(root, { store, onDone: boot }); return; }

  const sync = createSync({ store, storage: localStorage });
  if (new URLSearchParams(location.search).get('store') === 'memory') window.__bust = { store, sync };
  mountShell({ sync, store, session, root });

  const flush = () => sync.flush().catch(() => {});
  const refresh = async () => setRefreshOk(await sync.refresh());
  refresh().then(flush);
  window.addEventListener('online', () => { flush(); refresh(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') flush(); });
  timer = setInterval(flush, 30000);
}

boot();
if ('serviceWorker' in navigator && /^(https:|http:\/\/localhost)/.test(location.href)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
