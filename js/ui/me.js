// Ben sekmesi: kendi kartim, avatar/ad, yedek, cikis ve yonetici araclari.
import { esc, validPlayerName } from '../util.js';
import { avatarHtml } from '../avatars.js';
import { renderPlayerCard } from './table.js';
import { avatarPicker, errorText, claimStep } from './auth.js';
import { pickPlayerSheet } from './play.js';

const INVITE_RE = /^[A-Za-z0-9-]{4,32}$/;
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

export function renderMe(root, ctx) {
  const { sync, store, session, modal, flash } = ctx;
  let disposeCard = null;
  const pl = () => sync.data.players.find(p => p.id === session.playerId);

  root.innerHTML = '<div class="me scroll"></div>';
  const box = root.firstElementChild;

  if (!session.playerId) {
    box.innerHTML = `<h2 class="mh">${esc(session.username)}</h2><p class="sub">Henüz bir oyuncun yok.</p>`
      + '<button class="go" id="me-create" type="button">Oyuncunu oluştur</button>';
    box.querySelector('#me-create').addEventListener('click', () => {
      const app = document.querySelector('#app');
      claimStep(app, { store, onDone: () => location.reload() }, session.username);
    });
  } else {
    box.innerHTML = '<div id="me-card"></div>'
      + '<h3 class="lsec">Profil</h3>'
      + '<label class="lbl" for="me-name">Oyuncu adı</label>'
      + '<div class="row2"><input class="t" id="me-name" maxlength="20" autocomplete="off"><button type="button" class="btn" id="me-name-ok">Kaydet</button></div>'
      + '<p class="au-err" id="me-name-err" role="alert"></p>'
      + '<div class="lbl">Avatar</div><div id="me-av"></div>';
    disposeCard = renderPlayerCard(box.querySelector('#me-card'), ctx, session.playerId, { edit: false });
    const me = pl();
    const input = box.querySelector('#me-name');
    input.value = me ? me.name : '';
    const err = box.querySelector('#me-name-err');
    box.querySelector('#me-av').append(avatarPicker({
      current: me,
      onPick: async a => {
        try { await store.updatePlayer(session.playerId, a); await sync.refresh(); } catch (e) { err.textContent = errorText(e, 'player'); }
      },
    }));
    box.querySelector('#me-name-ok').addEventListener('click', async () => {
      const v = input.value.trim();
      err.textContent = '';
      if (!validPlayerName(v)) { err.textContent = 'Geçerli bir oyuncu adı yaz'; return; }
      try { await store.updatePlayer(session.playerId, { name: v }); await sync.refresh(); flash('✓', 'Ad değişti'); } catch (e) { err.textContent = errorText(e, 'player'); }
    });
  }

  const gen = document.createElement('div');
  gen.innerHTML = '<h3 class="lsec">Hesap</h3>'
    + '<button type="button" class="btn wide" id="me-backup">Yedeği indir</button>'
    + '<button type="button" class="btn wide" id="me-out">Çıkış yap</button>';
  box.append(gen);
  gen.querySelector('#me-backup').addEventListener('click', async () => {
    try {
      const data = await store.exportAll();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = `bust-yedek-${today()}.json`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { modal('Yedek alınamadı', errorText(e, 'user'), [{ label: 'Tamam' }]); }
  });
  // Cikista devam eden mac/kurulum ve kullaniciya ozel onbellek silinir; gonderim sirasi (bust.queue) silinmez.
  const out = async () => {
    try { await store.signOut(); } finally {
      try { for (const k of ['bust.game', 'bust.setup', 'bust.cache']) localStorage.removeItem(k); } catch (e) {}
      location.reload();
    }
  };
  gen.querySelector('#me-out').addEventListener('click', () => {
    const n = sync.pending();
    if (n > 0) {
      modal('Çıkış yapılsın mı?', `Gönderilmemiş ${n} maç var. Bu telefonda bekler, aynı hesapla tekrar girince gönderilir.`,
        [{ label: 'Yine de çık', cls: 'red', fn: out }, { label: 'Vazgeç' }]);
    } else out();
  });

  if (session.isAdmin) box.append(adminSection(ctx));

  return () => { if (disposeCard) disposeCard(); };
}

function adminSection(ctx) {
  const { sync, store, modal } = ctx;
  const sec = document.createElement('div');
  sec.id = 'me-admin';
  sec.innerHTML = '<h3 class="lsec">Yönetici</h3>'
    + '<div class="lbl">Şifre sıfırla</div>'
    + '<input class="t" id="ad-user" placeholder="Kullanıcı adı" aria-label="Kullanıcı adı" autocapitalize="none" autocomplete="off">'
    + '<input class="t" id="ad-pass" type="text" placeholder="Yeni şifre (en az 6)" aria-label="Yeni şifre" autocomplete="off" style="margin-top:8px">'
    + '<button type="button" class="btn wide" id="ad-reset">Şifreyi değiştir</button><p class="au-err" id="ad-reset-msg" role="alert"></p>'
    + '<div class="lbl">Davet kodu</div>'
    + '<input class="t" id="ad-code" placeholder="Yeni kod (4-32: harf, rakam, -)" aria-label="Yeni davet kodu" autocapitalize="none" autocomplete="off">'
    + '<button type="button" class="btn wide" id="ad-code-ok">Kodu değiştir</button><p class="au-err" id="ad-code-msg" role="alert"></p>'
    + '<div id="ad-link" hidden><input class="t" id="ad-link-t" readonly aria-label="Davet linki"><button type="button" class="btn wide" id="ad-copy">Kopyala</button></div>'
    + '<div class="lbl">Oyuncuları birleştir</div>'
    + '<div class="row2"><button type="button" class="btn" id="ad-keep">Kalacak: seç</button><button type="button" class="btn" id="ad-drop">Silinecek: seç</button></div>'
    + '<button type="button" class="btn wide" id="ad-merge" disabled>Birleştir</button><p class="au-err" id="ad-merge-msg" role="alert"></p>'
    + '<div class="lbl">Oyuncu sil (maçı olmayan)</div>'
    + '<button type="button" class="btn wide" id="ad-del">Oyuncu seç ve sil</button><p class="au-err" id="ad-del-msg" role="alert"></p>';
  const $ = s => sec.querySelector(s);
  const live = () => sync.data.players.filter(p => !p.deleted_at);
  const byId = id => live().find(p => p.id === id);
  const msg = (id, t) => { $(id).textContent = t; };

  $('#ad-reset').addEventListener('click', async () => {
    const u = $('#ad-user').value.trim(), pw = $('#ad-pass').value;
    msg('#ad-reset-msg', '');
    $('#ad-reset-msg').classList.remove('ok');
    if (!u) { msg('#ad-reset-msg', 'Kullanıcı adı yaz'); return; }
    if (pw.length < 6) { msg('#ad-reset-msg', 'Şifre en az 6 karakter olmalı'); return; }
    try {
      await store.resetPassword(u, pw);
      $('#ad-pass').value = '';
      sec.querySelector('#ad-reset-msg').textContent = 'Şifre değişti, kişiye ilet.';
      sec.querySelector('#ad-reset-msg').classList.add('ok');
    } catch (e) {
      sec.querySelector('#ad-reset-msg').classList.remove('ok');
      msg('#ad-reset-msg', e && e.code === 'not_found' ? 'Böyle bir kullanıcı yok' : errorText(e, 'user'));
    }
  });

  $('#ad-code-ok').addEventListener('click', async () => {
    const c = $('#ad-code').value.trim();
    msg('#ad-code-msg', '');
    if (!INVITE_RE.test(c)) { msg('#ad-code-msg', 'Kod 4-32 karakter olmalı: harf, rakam ve -'); return; }
    try {
      await store.setInviteCode(c);
      $('#ad-link').hidden = false;
      $('#ad-link-t').value = location.origin + location.pathname + '#davet=' + c;
    } catch (e) { msg('#ad-code-msg', errorText(e, 'user')); }
  });
  $('#ad-copy').addEventListener('click', async () => {
    const t = $('#ad-link-t');
    try { await navigator.clipboard.writeText(t.value); $('#ad-copy').textContent = 'Kopyalandı'; } catch (e) { t.focus(); t.select(); }
  });

  const sel = { keep: null, drop: null };
  const paintMerge = () => {
    $('#ad-keep').textContent = sel.keep ? 'Kalacak: ' + byId(sel.keep)?.name : 'Kalacak: seç';
    $('#ad-drop').textContent = sel.drop ? 'Silinecek: ' + byId(sel.drop)?.name : 'Silinecek: seç';
    $('#ad-merge').disabled = !(sel.keep && sel.drop);
  };
  const pickFor = (k, other, title) => () => pickPlayerSheet({
    players: live(), exclude: sel[other] ? [sel[other]] : [], title,
    onPick: id => { sel[k] = id; paintMerge(); },
  });
  $('#ad-keep').addEventListener('click', pickFor('keep', 'drop', 'Kalacak oyuncu'));
  $('#ad-drop').addEventListener('click', pickFor('drop', 'keep', 'Silinecek oyuncu'));
  $('#ad-merge').addEventListener('click', () => {
    const k = byId(sel.keep), d = byId(sel.drop);
    if (!k || !d) return;
    msg('#ad-merge-msg', '');
    modal('Birleştirilsin mi?', `${d.name} oyuncusunun tüm maçları ${k.name} oyuncusuna geçer, ${d.name} silinir. Geri alınamaz.`, [
      { label: 'Birleştir', cls: 'red', fn: async () => {
        try {
          await store.mergePlayers(k.id, d.id);
          sel.keep = sel.drop = null; paintMerge();
          await sync.refresh();
        } catch (e) { msg('#ad-merge-msg', e && e.code === 'conflict' ? 'İkisi de bir kullanıcıya bağlı, birleştirilemez' : errorText(e, 'user')); }
      } },
      { label: 'Vazgeç' },
    ]);
  });

  $('#ad-del').addEventListener('click', () => pickPlayerSheet({
    players: live(), title: 'Silinecek oyuncu',
    onPick: id => {
      const p = byId(id);
      if (!p) return;
      msg('#ad-del-msg', '');
      modal('Oyuncu silinsin mi?', `${p.name} silinecek.`, [
        { label: 'Sil', cls: 'red', fn: async () => {
          try { await store.deletePlayer(id); await sync.refresh(); } catch (e) {
            msg('#ad-del-msg', e && e.code === 'conflict' ? 'Maçı olan oyuncu silinemez' : errorText(e, 'user'));
          }
        } },
        { label: 'Vazgeç' },
      ]);
    },
  }));
  return sec;
}
