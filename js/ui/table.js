// Tablo sekmesi: lig siralamasi ve oyuncu karti. Karti Ben ekrani da kullanir (renderPlayerCard).
import { esc } from '../util.js';
import { avatarHtml } from '../avatars.js';
import { leaderboard, playerStats, playerMatches, periodFilter } from '../stats.js';
import { canDeleteMatch } from '../bracket.js';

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

const formDots = form => `<span class="form" aria-label="Son maçlar">${form.map(f => `<i class="${f === 'W' ? 'w' : 'l'}"></i>`).join('')}</span>`;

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
    + `<span class="nm">${esc(r.player.name)}</span>`
    + `<span class="c">${r.played}</span><span class="c">${r.wins}</span><span class="c">${fmtPct(r.winPct)}</span>`
    + `<span class="c">${fmtAvg(r.avg)}</span><span class="c">${r.best}</span>${formDots(r.form)}</button>`;

  function paint() {
    if (!alive || card) return;
    const { matches, players } = sync.data;
    const lb = leaderboard(matches, players, period, new Date());
    const ranked = lb.ranked.slice();
    if (sortKey !== 'winPct') ranked.sort((a, b) => b[sortKey] - a[sortKey] || b.winPct - a.winPct || b.avg - a.avg);
    const empty = !ranked.length && !lb.few.length;
    const head = `<div class="lhead"><span class="rk"></span><span class="av"></span><span class="nm"></span>`
      + COLS.map(c => `<button type="button" class="c" data-sort="${c.key}" aria-pressed="${sortKey === c.key}">${c.label}</button>`).join('')
      + `<span class="form-h">Form</span></div>`;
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

export function renderPlayerCard(root, ctx, playerId, opts = {}) {
  const { sync, store, modal } = ctx;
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
      return `<li class="mrow"><span class="d">${esc(dayFmt.format(new Date(m.played_at)))}</span>`
        + `<span class="tm">${m.teams.map((x, i) => `<span class="${i === m.winner_team ? 'win' : ''}">${esc(x.name)}</span>`).join(' - ')}</span>`
        + `<span class="res ${won ? 'w' : 'l'}">${won ? 'Kazandı' : 'Kaybetti'}</span>`
        + `<button type="button" class="del" data-del="${esc(m.id)}" aria-label="Maçı sil"${ok ? '' : ' disabled'}>Sil</button>`
        + (ok ? '' : `<small class="why">Sonraki turda oynandığı için silinemez</small>`) + `</li>`;
    };
    root.innerHTML = `<div class="pcard">`
      + (opts.onBack ? `<button type="button" class="back" data-back>‹ Tablo</button>` : '')
      + `<div class="phead">${avatarHtml(player, 'lg')}<div><h2>${esc(player ? player.name : 'Oyuncu')}</h2>`
      + (champs ? `<span class="trophy">🏆 x ${champs}</span>` : '') + `</div></div>`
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
    try {
      await store.deleteMatch(id);
    } catch (e) {
      const msg = e && e.code === 'conflict' ? 'Bu maçın kazananı turnuvada sonraki turu oynadı, önce o maçı sil.'
        : e && e.code === 'offline' ? 'Silmek için internet gerekiyor.' : 'Maç silinemedi.';
      modal('Silinemedi', msg, [{ label: 'Tamam' }]);
      return;
    }
    await sync.refresh();
  }

  const onClick = e => {
    if (e.target.closest('[data-back]')) { opts.onBack && opts.onBack(); return; }
    const per = e.target.closest('[data-period]');
    if (per) { period = per.dataset.period; paint(); return; }
    const d = e.target.closest('[data-del]');
    if (d && !d.disabled) {
      modal('Bu maç silinsin mi?', 'Tablodan düşer.', [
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
