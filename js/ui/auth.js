// Giris, kayit, sahiplenme ve avatar secici; "Ana ekrana ekle" ipucu.
import { esc, validUsername, validPlayerName } from '../util.js';
import { EMOJIS, COLORS, randomAvatar, avatarHtml } from '../avatars.js';

const MSG = {
  invalid_invite: 'Davet kodu geçersiz',
  auth: 'Kullanıcı adı ya da şifre yanlış',
  offline: 'İnternet bağlantısı yok, sonra tekrar dene',
  rate_limited: 'Çok fazla deneme oldu, birkaç dakika sonra tekrar dene',
  offline_login: 'İnternet bağlantısı yok, giriş için bağlantı gerekiyor',
};

// ctx: 'user' (kullanici adi), 'player' (oyuncu adi) ya da 'login' (giris/kayit formu: cevrimdisi metni farkli).
export function errorText(e, ctx = 'user') {
  const code = e && e.code;
  if (code === 'taken') return ctx === 'player' ? 'Bu isimde bir oyuncu var, başka bir isim yaz' : 'Bu kullanıcı adı alınmış';
  if (code === 'invalid') return ctx === 'player' ? 'Geçerli bir oyuncu adı yaz' : 'Şifre en az 6 karakter olmalı';
  if (code === 'conflict') return 'Bu oyuncu az önce başka biri tarafından alındı';
  if (code === 'offline' && ctx === 'login') return MSG.offline_login;
  return MSG[code] || 'Bir sorun oluştu, tekrar dene';
}

// Davet hash'i: #davet=KOD -> bust.invite, adres cubugundan silinir.
export function captureInvite() {
  const m = /^#davet=(.+)$/.exec(location.hash);
  if (!m) return false;
  try { localStorage.setItem('bust.invite', decodeURIComponent(m[1])); } catch (e) {}
  history.replaceState(null, '', location.pathname + location.search);
  return true;
}

// Emoji izgarasi + renk sirasi + canli onizleme. onPick her degisimde { emoji, color } alir.
export function avatarPicker({ current, onPick }) {
  const cur = { emoji: current && EMOJIS.includes(current.emoji) ? current.emoji : EMOJIS[0], color: current && COLORS.includes(current.color) ? current.color : COLORS[0] };
  const el = document.createElement('div');
  el.className = 'avp';
  el.innerHTML = '<div class="avp-prev"></div>'
    + `<div class="avp-grid" role="group" aria-label="Emoji">${EMOJIS.map(x => `<button type="button" data-emoji="${x}" aria-label="${x}">${x}</button>`).join('')}</div>`
    + `<div class="avp-cols" role="group" aria-label="Renk">${COLORS.map(c => `<button type="button" data-color="${c}" aria-label="Renk ${c}" style="background:${c}"></button>`).join('')}</div>`;
  const paint = () => {
    el.querySelector('.avp-prev').innerHTML = avatarHtml(cur, 'lg');
    for (const b of el.querySelectorAll('[data-emoji]')) b.setAttribute('aria-pressed', String(b.dataset.emoji === cur.emoji));
    for (const b of el.querySelectorAll('[data-color]')) b.setAttribute('aria-pressed', String(b.dataset.color === cur.color));
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.emoji) cur.emoji = b.dataset.emoji;
    else if (b.dataset.color) cur.color = b.dataset.color;
    else return;
    paint();
    onPick && onPick({ ...cur });
  });
  paint();
  return el;
}

const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

function a2hsTip() {
  let seen = false;
  try { seen = localStorage.getItem('bust.a2hs') === '1'; } catch (e) {}
  if (seen || standalone()) return null;
  try { localStorage.setItem('bust.a2hs', '1'); } catch (e) {}
  const el = document.createElement('div');
  el.className = 'a2hs';
  el.innerHTML = '<p>Bust\'ı ana ekrana ekle: uygulama gibi açılır, kayıtların telefonda güvende kalır. iPhone: Paylaş → Ana Ekrana Ekle. Android: menü → Ana ekrana ekle.</p><button id="a2hs-x" type="button" aria-label="Kapat">×</button>';
  el.querySelector('button').addEventListener('click', () => el.remove());
  return el;
}

const setErr = (box, msg) => { box.querySelector('.au-err').textContent = msg; };
const busy = (btn, on) => { btn.disabled = on; };

// Kayit sonrasi oyuncu adimi: listeden sahiplen ya da yeni olustur, sonra avatar. Ben ekrani da kullanir.
export function claimStep(root, { store, onDone }, username) {
  const frame = inner => {
    root.innerHTML = `<div class="auth scroll"><h1>Bust</h1>${inner}</div>`;
    return root.querySelector('.auth');
  };
  async function start() {
    let guests = [];
    try { guests = (await store.listPlayers()).filter(p => !p.user_id).sort((a, b) => a.name.localeCompare(b.name, 'tr')); } catch (e) {}
    if (!guests.length) { await createOwn(username); return; }
    const box = frame('<h2>Listede zaten var mısın?</h2><p class="sub">Biri sensen seç: eski maçların senin olur.</p>'
      + `<div class="claims">${guests.map(p => `<button type="button" class="claim" data-claim="${esc(p.id)}">${avatarHtml(p, 'md')}<span class="cn">${esc(p.name)}</span></button>`).join('')}</div>`
      + '<p class="au-err" id="au-err" role="alert"></p>'
      + '<button class="go" id="au-new" type="button">Hayır, yeniyim</button>');
    box.querySelector('#au-new').addEventListener('click', () => createOwn(username).catch(() => {}));
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-claim]');
      if (!b) return;
      try {
        const p = await store.claimPlayer(b.dataset.claim);
        avatarStep(p);
      } catch (er) {
        setErr(box, errorText(er, 'player'));
        if (er && er.code === 'conflict') b.remove();
      }
    });
  }

  // Oyuncu adi: varsayilan kullanici adi; cakisirsa baska ad istenir.
  async function createOwn(name, notice) {
    const av = randomAvatar();
    if (name && validPlayerName(name)) {
      try { avatarStep(await store.createOwnPlayer({ name, ...av })); return; } catch (e) {
        if (!e || e.code !== 'taken') { askName(name, errorText(e, 'player'), av); return; }
        notice = errorText(e, 'player');
      }
    }
    askName(name, notice, av);
  }

  function askName(name, notice, av) {
    const box = frame('<h2>Oyuncu adın</h2><p class="sub">Tabloda bu adla görünürsün.</p>'
      + `<input class="t" id="au-pname" maxlength="20" value="${esc(name || '')}" aria-label="Oyuncu adı">`
      + `<p class="au-err" id="au-err" role="alert">${esc(notice || '')}</p>`
      + '<button class="go" id="au-pname-ok" type="button">Devam</button>');
    const ok = box.querySelector('#au-pname-ok');
    ok.addEventListener('click', async () => {
      const v = box.querySelector('#au-pname').value.trim();
      if (!validPlayerName(v)) { setErr(box, 'Geçerli bir oyuncu adı yaz'); return; }
      busy(ok, true);
      try { avatarStep(await store.createOwnPlayer({ name: v, ...av })); } catch (e) { setErr(box, errorText(e, 'player')); busy(ok, false); }
    });
  }

  function avatarStep(player) {
    let pick = { emoji: player.emoji, color: player.color };
    const box = frame('<h2>Avatarını seç</h2><div id="av-slot"></div><button class="go" id="av-done" type="button">Bitti</button>');
    box.querySelector('#av-slot').append(avatarPicker({ current: pick, onPick: a => { pick = a; } }));
    const done = box.querySelector('#av-done');
    done.addEventListener('click', async () => {
      busy(done, true);
      try {
        if (pick.emoji !== player.emoji || pick.color !== player.color) await store.updatePlayer(player.id, pick);
      } catch (e) { /* avatar sonradan Ben'den degistirilebilir */ }
      onDone();
    });
  }

  return start();
}

export function renderAuth(root, { store, onDone }) {
  const fresh = captureInvite();
  let invite = (() => { try { return localStorage.getItem('bust.invite') || ''; } catch (e) { return ''; } })();
  const frame = (inner) => {
    root.innerHTML = `<div class="auth scroll"><h1>Bust</h1>${inner}</div>`;
    return root.querySelector('.auth');
  };
  const tip = a2hsTip();
  const withTip = box => { if (tip) box.append(tip); };

  function form(mode, keep = {}) {
    const up = mode === 'up';
    const box = frame(
      `<div class="seg" role="group"><button type="button" data-mode="in" aria-pressed="${!up}">Giriş</button><button type="button" data-mode="up" aria-pressed="${up}">Kayıt</button></div>`
      + '<label class="lbl" for="au-user">Kullanıcı adı</label><input class="t" id="au-user" autocomplete="username" autocapitalize="none" spellcheck="false">'
      + '<label class="lbl" for="au-pass">Şifre</label>'
      + `<input class="t" id="au-pass" type="password" autocomplete="${up ? 'new-password' : 'current-password'}"${up ? ' placeholder="En az 6 karakter"' : ''}>`
      + (up && !invite ? '<label class="lbl" for="au-code">Davet kodu</label><input class="t" id="au-code" autocapitalize="characters" spellcheck="false">' : '')
      + '<p class="au-err" id="au-err" role="alert"></p>'
      + `<button class="go" id="au-submit" type="button">${up ? 'Kayıt ol' : 'Giriş yap'}</button>`);
    withTip(box);
    if (keep.username) box.querySelector('#au-user').value = keep.username;
    if (keep.code) box.querySelector('#au-code').value = keep.code;
    if (keep.error) box.querySelector('#au-err').textContent = keep.error;
    for (const b of box.querySelectorAll('[data-mode]')) b.addEventListener('click', () => form(b.dataset.mode));
    const submit = box.querySelector('#au-submit');
    const run = async () => {
      const username = box.querySelector('#au-user').value.trim();
      const password = box.querySelector('#au-pass').value;
      const err = box.querySelector('#au-err');
      err.textContent = '';
      if (!validUsername(username)) { err.textContent = 'Kullanıcı adı 3-20 karakter: harf, rakam, _ ve . olabilir'; return; }
      busy(submit, true);
      try {
        if (up) {
          const code = invite || box.querySelector('#au-code').value.trim();
          await store.signUp(username, password, code);
          try { localStorage.removeItem('bust.invite'); } catch (x) { /* onemsiz */ }
          await claimStep(root, { store, onDone }, username);
        } else {
          await store.signIn(username, password);
          onDone();
        }
      } catch (e) {
        // Eski/gecersiz kayitli kod: unut, kod alanini doldurup goster ki duzeltilebilsin.
        if (up && invite && e && e.code === 'invalid_invite') {
          const stale = invite;
          invite = '';
          try { localStorage.removeItem('bust.invite'); } catch (x) { /* onemsiz */ }
          form('up', { username, code: stale, error: errorText(e, 'login') });
          return;
        }
        err.textContent = errorText(e, 'login');
        busy(submit, false);
      }
    };
    submit.addEventListener('click', run);
    box.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
  }

  form(fresh ? 'up' : 'in');
}
