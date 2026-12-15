// Tablo sekmesi: lig siralamasi ve oyuncu karti. Karti Ben ekrani da kullanir (renderPlayerCard).
import { esc, validPlayerName } from '../util.js';
import { avatarHtml } from '../avatars.js';
import { leaderboard, playerStats, playerMatches, periodFilter } from '../stats.js';
import { canDeleteMatch } from '../bracket.js';
import { avatarPicker, errorText } from './auth.js';

const nf1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtAvg = v => nf1.format(v);
const fmtPct = v => '%' + Math.round(v);
const dayFmt = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short' });

const COLS = [
  { key: 'played', label: 'Maç' },
  { key: 'wins', label: 'G' },
  { key: 'winPct', label: '%' },
  { key: 'avg', label: 'Ort.' },
  { key: 'best', label: 'En yük.' },
];

const formDots = form => `<span class="form" role="img" aria-label="Son maçlar: ${form.map(f => (f === 'W' ? 'galibiyet' : 'mağlubiyet')).join(', ') || 'yok'}">${form.map(f => `<i class="${f === 'W' ? 'w' : 'l'}"></i>`).join('')}</span>`;

function periodSeg(period) {
  return `<div class="seg" role="group" aria-label="Dönem">`
    + `<button type="button" data-period="month" aria-pressed="${period === 'month'}">Bu ay</button>`
    + `<button type="button" data-period="all" aria-pressed="${period === 'all'}">Tüm zamanlar</button></div>`;
}

export function renderTable(root, ctx) {
  const { sync } = ctx;
  let period = 'month';
  let sortKey = 'winPct';
  let card = null; // aciksa kart ekraninin dispose'u
  let alive = true;

  const row = (r, i) => `<button type="button" class="lrow" data-player="${esc(r.player.id)}">`
    + `<span class="rk">${i == null ? '' : i + 1}</span>${avatarHtml(r.player, 'sm')}`
    + `<span class="nm"><b class="n">${esc(r.player.name)}</b>${formDots(r.form)}</span>`
    + `<span class="c">${r.played}</span><span class="c">${r.wins}</span><span class="c">${fmtPct(r.winPct)}</span>`
    + `<span class="c">${fmtAvg(r.avg)}</span><span class="c">${r.best}</span></button>`;

  function paint() {
    if (!alive || card) return;
    const { matches, players } = sync.data;
    const lb = leaderboard(matches, players, period, new Date());
    const ranked = lb.ranked.slice();
    if (sortKey !== 'winPct') ranked.sort((a, b) => b[sortKey] - a[sortKey] || b.winPct - a.winPct || b.avg - a.avg);
    const empty = !ranked.length && !lb.few.length;
    const head = `<div class="lhead"><span class="rk"></span><span class="av"></span><span class="nm"></span>`
      + COLS.map(c => `<button type="button" class="c" data-sort="${c.key}" aria-pressed="${sortKey === c.key}">${c.label}</button>`).join('')
      + `</div>`;
    let body;
    if (empty) {
      body = period === 'month'
        ? `<div class="lempty"><p>Bu ay henüz maç yok</p><button type="button" class="chip" data-period="all">Tüm zamanlar</button></div>`
        : `<div class="lempty"><p>Henüz maç yok</p></div>`;
    } else {
      body = head + ranked.map((r, i) => row(r, i)).join('')
        + (lb.few.length ? `<h3 class="lsec">Az maç oynayanlar</h3>` + lb.few.map(r => row(r, null)).join('') : '');
    }
    root.innerHTML = `<div class="lig">${periodSeg(period)}<div class="llist">${body}</div></div>`;
  }

  const onClick = e => {
    if (card) return;
    const per = e.target.closest('[data-period]');
    if (per) { period = per.dataset.period; paint(); return; }
    const so = e.target.closest('[data-sort]');
    if (so) { sortKey = so.dataset.sort; paint(); return; }
    const pl = e.target.closest('[data-player]');
    if (pl) {
      card = renderPlayerCard(root, ctx, pl.dataset.player, {
        period, onBack: () => { if (card) card(); card = null; paint(); },
      });
    }
  };
  root.addEventListener('click', onClick);
  const unsub = sync.onChange(paint);
  paint();
  return () => {
    alive = false; unsub(); root.removeEventListener('click', onClick);
    if (card) { card(); card = null; }
  };
}

// Oyuncu duzenleme alt sayfasi (ad + avatar). Misafiri herkes, kendi oyuncusunu sahibi, hepsini yonetici duzenler.
function editPlayerSheet({ player, store, sync }) {
  const el = document.createElement('div');
  el.id = 'sheet'; el.className = 'modal sheet';
  el.innerHTML = '<div class="box" role="dialog" aria-modal="true"><h3>Oyuncuyu düzenle</h3>'
    + '<label class="lbl" for="ep-name">Ad</label><input class="t" id="ep-name" maxlength="20" autocomplete="off">'
    + '<div class="lbl">Avatar</div><div id="ep-av"></div><p class="au-err" id="ep-err" role="alert"></p>'
    + '<div class="mb"><button type="button" class="red" id="ep-ok">Kaydet</button><button type="button" data-close>Vazgeç</button></div></div>';
  let av = { emoji: player.emoji, color: player.color };
  el.querySelector('#ep-name').value = player.name;
  el.querySelector('#ep-av').append(avatarPicker({ current: player, onPick: a => { av = a; } }));
  const close = () => el.remove();
  el.addEventListener('click', async e => {
    if (e.target === el || e.target.closest('[data-close]')) { close(); return; }
    if (!e.target.closest('#ep-ok')) return;
    const err = el.querySelector('#ep-err'), name = el.querySelector('#ep-name').value.trim();
    err.textContent = '';
    if (!validPlayerName(name)) { err.textContent = 'Geçerli bir oyuncu adı yaz'; return; }
    const patch = { emoji: av.emoji, color: av.color };
    if (name !== player.name) patch.name = name;
    try { await store.updatePlayer(player.id, patch); } catch (x) { err.textContent = errorText(x, 'player'); return; }
    close();
    await sync.refresh();
  });
  document.body.append(el);
  el.querySelector('#ep-name').focus();
}

export function renderPlayerCard(root, ctx, playerId, opts = {}) {
  const { sync, store, modal, session } = ctx;
  let period = opts.period || 'all';
  let alive = true;

  function paint() {
    if (!alive) return;
    const { matches, players, tournaments } = sync.data;
    const player = players.find(p => p.id === playerId);
    const inPeriod = periodFilter(matches, period, new Date());
    const s = playerStats(inPeriod, playerId);
    const list = playerMatches(inPeriod, playerId);
    const champs = tournaments.filter(t => t.status === 'done' && t.champion_team != null
      && (t.teams[t.champion_team]?.players || []).includes(playerId)).length;
    const stat = (v, l) => `<div class="st"><b class="num">${v}</b><span>${l}</span></div>`;
    const matchRow = m => {
      const ti = m.teams.findIndex(t => t.players.includes(playerId));
      const won = m.winner_team === ti;
      const t = m.tournament_id && tournaments.find(x => x.id === m.tournament_id);
      const ok = !t || canDeleteMatch(t, matches, m.id);
      // Sil yalniz maci girene ve yoneticiye gorunur; sunucu da ayni kurali uygular.
      const mine = !!session && (m.created_by === session.userId || session.isAdmin || sync.statusOf(m.id) === 'queued');
      return `<li class="mrow"><span class="d">${esc(dayFmt.format(new Date(m.played_at)))}</span>`
        + `<span class="tm">${m.teams.map((x, i) => `<span class="${i === m.winner_team ? 'tw' : ''}">${esc(x.name)}</span>`).join(' - ')}</span>`
        + `<span class="res ${won ? 'w' : 'l'}">${won ? 'Kazandı' : 'Kaybetti'}</span>`
        + (mine ? `<button type="button" class="del" data-del="${esc(m.id)}" aria-label="Maçı sil"${ok ? '' : ' disabled'}>Sil</button>`
        + (ok ? '' : `<small class="why">Sonraki turda oynandığı için silinemez</small>`) : '') + `</li>`;
    };
    root.innerHTML = `<div class="pcard">`
      + (opts.onBack ? `<button type="button" class="back" data-back>‹ Tablo</button>` : '')
      + `<div class="phead">${avatarHtml(player, 'lg')}<div><h2>${esc(player ? player.name : 'Oyuncu')}</h2>`
      + (champs ? `<span class="trophy">🏆 x ${champs}</span>` : '') + `</div>`
      + (player && opts.edit !== false && (!player.user_id || (session && (session.userId === player.user_id || session.isAdmin)))
        ? `<button type="button" class="ib" data-edit>Düzenle</button>` : '') + `</div>`
      + periodSeg(period)
      + (s.played ? `<div class="stats">${stat(s.played, 'Maç')}${stat(s.wins, 'Galibiyet')}${stat(fmtPct(s.winPct), 'Galibiyet %')}`
        + `${stat(s.turns, 'Toplam tur')}${stat(s.total, 'Toplam skor')}${stat(fmtAvg(s.avg), 'Ortalama')}${stat(s.best, 'En yüksek tur')}`
        + `${stat(s.finishes, 'Bitirici atış')}${stat(s.busts, 'Bust')}${stat(s.t100, '100+')}${stat(s.t140, '140+')}</div>`
        + `<div class="pform"><span>Form</span>${formDots(s.form)}</div>`
        : `<p class="lempty">Henüz maç yok</p>`)
      + (list.length ? `<h3 class="lsec">Son maçlar</h3><ul class="mlist">${list.slice(0, 20).map(matchRow).join('')}</ul>` : '')
      + `</div>`;
  }

  async function del(id) {
    // Henuz gonderilmemis mac sunucuda yok: kuyruktan cekilir, sunucuya silme istegi gitmez.
    if (sync.statusOf(id) === 'queued') {
      sync.retractMatch(id);
      sync.flush().catch(() => {});
      return;
    }
    try {
      await store.deleteMatch(id);
    } catch (e) {
      const msg = e && e.code === 'conflict' && e.reason === 'tournament_busy'
          ? 'Bu maçın turnuvası bitti ve şu an başka bir turnuva sürüyor, önce o turnuvayı bitir ya da iptal et.'
        : e && e.code === 'conflict' ? 'Bu maçın kazananı turnuvada sonraki turu oynadı, önce o maçı sil.'
        : e && e.code === 'forbidden' ? 'Maçı yalnız onu giren kişi ya da yönetici silebilir.'
        : e && e.code === 'offline' ? 'Silmek için internet gerekiyor.'
        : e && e.code === 'rate_limited' ? 'Çok fazla deneme oldu, birkaç dakika sonra tekrar dene.' : 'Maç silinemedi.';
      modal('Silinemedi', msg, [{ label: 'Tamam' }]);
      return;
    }
    await sync.refresh();
  }

  const onClick = e => {
    if (e.target.closest('[data-back]')) { opts.onBack && opts.onBack(); return; }
    if (e.target.closest('[data-edit]')) {
      const player = sync.data.players.find(p => p.id === playerId);
      if (player) editPlayerSheet({ player, store, sync });
      return;
    }
    const per = e.target.closest('[data-period]');
    if (per) { period = per.dataset.period; paint(); return; }
    const d = e.target.closest('[data-del]');
    if (d && !d.disabled) {
      modal('Bu maç silinsin mi?', 'Emin misin? Maç tablodan ve istatistiklerden düşer.', [
        { label: 'Sil', cls: 'red', fn: () => del(d.dataset.del) },
        { label: 'Vazgeç' },
      ]);
    }
  };
  root.addEventListener('click', onClick);
  const unsub = sync.onChange(paint);
  paint();
  return () => { alive = false; unsub(); root.removeEventListener('click', onClick); };
}
