// Turnuva sekmesi: yeni turnuva kurulumu, kura onizlemesi, eleme agaci, sampiyon ekrani ve sampiyonlar listesi.
import { esc, ls } from '../util.js';
import { avatarHtml } from '../avatars.js';
import { makeDraw, bracketState, seriesLabel, roundsOf, championDate, activeClaim } from '../bracket.js';
import { buildTeams, ratingsFrom } from '../teams.js';
import { startMatch, pickPlayerSheet } from './play.js';

const PRESETS = [201, 301, 501, 701];
const MIN_TEAMS = 3, MAX_TEAMS = 16, MAX_PLAYERS = 4;
const CLAIM_TTL_MS = 30 * 60 * 1000;

const newTeam = () => ({ name: '', players: [null] });
const newDraft = () => ({ name: '', start: 301, final: 1, teams: [newTeam(), newTeam(), newTeam()] });
const trDate = iso => new Date(iso).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
const roundTitle = (r, R) => (r === R ? 'Final' : r === R - 1 ? 'Yarı final' : `${r}. Tur`);

export function renderTournament(root, ctx) {
  const { sync, store, session, modal } = ctx;
  let alive = true;
  let mode = ctx.params && ctx.params.champion ? 'champion' : 'main'; // main | new | preview | champion
  let draft = newDraft();
  let draw = null;
  let sheet = null;

  const playerOf = id => sync.data.players.find(p => p.id === id);
  const active = () => sync.data.tournaments.find(t => t.status === 'active');
  const teamAvatars = (t, size = 'sm') => t.players.map(id => { const p = playerOf(id); return p ? avatarHtml(p, size) : ''; }).join('');
  const defaultName = t => t.players.filter(Boolean).map(id => playerOf(id)?.name || 'Oyuncu').join(' & ');

  const closeSheet = () => { if (sheet) { sheet.remove(); sheet = null; } };
  function openSheet() {
    closeSheet();
    sheet = document.createElement('div');
    sheet.id = 'sheet'; sheet.className = 'modal sheet';
    sheet.innerHTML = '<div class="box" role="dialog" aria-modal="true"></div>';
    sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) closeSheet(); });
    document.body.append(sheet);
    return sheet.firstElementChild;
  }

  const picked = () => new Set(draft.teams.flatMap(t => t.players.filter(Boolean)));

  // ---- Agac ----
  function claimOf(slot) {
    const t = active();
    return t ? activeClaim(sync.data.claims, sync.data.matches, { tid: t.id, slot, userId: session.userId, ttlMs: CLAIM_TTL_MS }) : null;
  }

  function slotHtml(t, s, preview) {
    const row = (ti, i) => {
      if (ti === null) return `<div class="tb-team empty"><span class="nm">${s.bye ? 'Bay' : 'Bekleniyor'}</span></div>`;
      const tm = t.teams[ti];
      const w = s.winner === ti;
      return `<div class="tb-team${w ? ' won' : ''}"><span class="tb-av">${teamAvatars(tm)}</span><span class="nm">${esc(tm.name)}</span>`
        + (s.bestOf > 1 && s.teams[0] !== null && s.teams[1] !== null ? `<b class="num">${s.wins[i]}</b>` : '')
        + (s.bye ? '<span class="tb-bye">Bay</span>' : w ? '<span class="tb-ok">✓</span>' : '') + '</div>';
    };
    const cl = !preview && s.playable ? claimOf(s.slot) : null;
    return `<div class="tb-slot${s.bye ? ' bye' : ''}${s.winner !== null && !s.bye ? ' done' : ''}" data-slot="${s.slot}">`
      + row(s.teams[0], 0) + row(s.teams[1], 1)
      + (s.bestOf > 1 ? `<div class="tb-meta">3'te 2${s.teams[0] !== null && s.teams[1] !== null ? ` · <span class="tb-series num">${seriesLabel(s)}</span>` : ''}</div>` : '')
      + (cl ? `<div class="tb-meta tb-claim">${esc(cl.username)} oynatıyor</div>` : '')
      + (!preview && s.playable ? `<button type="button" class="tb-go" data-startslot="${s.slot}">Başlat</button>` : '')
      + '</div>';
  }

  function bracketHtml(t, state, preview) {
    const R = roundsOf(t.draw.size);
    return `<div class="tb-cols">${state.rounds.map((round, k) => `<div class="tb-round"><h3>${roundTitle(k + 1, R)}</h3>`
      + round.map(s => slotHtml(t, s, preview)).join('') + '</div>').join('')}</div>`;
  }

  // ---- Ana gorunum ----
  function mainView() {
    const t = active();
    if (!t) {
      const done = sync.data.tournaments.filter(x => x.status === 'done' && x.champion_team != null)
        .map(x => ({ t: x, at: championDate(x, sync.data.matches) }))
        .sort((a, b) => (a.at < b.at ? 1 : -1));
      root.innerHTML = '<div class="tn scroll"><h2 class="mh">Turnuva</h2>'
        + '<button type="button" class="go" id="tn-new">Yeni turnuva</button>'
        + '<h3 class="lsec">Şampiyonlar</h3>'
        + (done.length ? `<ul class="champs">${done.map(({ t: x, at }) => { const c = x.teams[x.champion_team]; return `<li><div><b>${esc(x.name)}</b><small>${trDate(at)}</small></div><div class="ch-team"><span class="tb-av">${teamAvatars(c)}</span><span class="nm">${esc(c.name)}</span></div></li>`; }).join('')}</ul>`
          : '<p class="lempty">Henüz şampiyon yok</p>')
        + '</div>';
      return;
    }
    const state = bracketState(t, sync.data.matches);
    const champ = state.champion;
    root.innerHTML = `<div class="tn scroll"><div class="tn-head"><div><h2 class="mh">${esc(t.name)}</h2>`
      + `<p class="sub">${t.start_score} · Final ${t.final_best_of === 3 ? "3'te 2" : 'tek maç'}</p></div>${canCancel(t) ? '<button type="button" class="ib" id="tn-menu">Menü</button>' : ''}</div>`
      + (champ !== null ? `<p class="tn-champ">🏆 Şampiyon: <b>${esc(t.teams[champ].name)}</b></p>` : '')
      + bracketHtml(t, state, false) + '</div>';
  }

  // ---- Yeni turnuva ----
  function formView() {
    const startOn = draft.start, custom = !PRESETS.includes(startOn);
    root.innerHTML = `<div class="tn scroll"><div class="tn-head"><h2 class="mh">Yeni turnuva</h2><button type="button" class="ib" id="tn-back">Vazgeç</button></div>`
      + '<label class="lbl" for="tn-name">Turnuva adı</label><input class="t" id="tn-name" maxlength="30" autocomplete="off" placeholder="Ofis kupası">'
      + '<div class="lbl">Kaçtan düşülecek?</div><div class="chips">'
      + PRESETS.map(n => `<button type="button" class="chip num ${startOn === n ? 'on' : ''}" data-start="${n}">${n}</button>`).join('')
      + `<input class="chip ${custom ? 'on' : ''}" id="tn-custom" inputmode="numeric" placeholder="Başka" aria-label="Başka bir başlangıç sayısı" value="${custom ? startOn : ''}"></div>`
      + '<div class="lbl">Final</div><div class="seg"><button type="button" data-final="1" aria-pressed="' + (draft.final === 1) + '">Tek maç</button>'
      + '<button type="button" data-final="3" aria-pressed="' + (draft.final === 3) + '">3\'te 2</button></div>'
      + `<div class="lbl">Takımlar (${draft.teams.length})</div><div class="row2"><button class="ib" id="tn-build" type="button">Takım kur</button></div><div style="height:10px"></div>`
      + draft.teams.map((t, i) => `<section class="team" style="--c:var(--cre)"><div class="trow"><input class="t tn" data-tteam="${i}" value="${esc(t.name)}" placeholder="${esc(defaultName(t) || `Takım ${i + 1}`)}" aria-label="Takım ${i + 1} adı" autocomplete="off">`
        + (draft.teams.length > MIN_TEAMS ? `<button class="x" data-rmt="${i}" aria-label="Takımı çıkar">×</button>` : '') + '</div>'
        + t.players.map((id, j) => { const p = id && playerOf(id); return `<div class="trow"><button type="button" class="slot ${p ? '' : 'empty'}" data-slot="${i}-${j}" aria-label="Oyuncu ${j + 1} seç">${p ? `${avatarHtml(p, 'sm')}<span class="nm">${esc(p.name)}</span>` : '<span class="nm">Oyuncu seç</span>'}</button>${t.players.length > 1 ? `<button class="x" data-rmp="${i}-${j}" aria-label="Oyuncuyu çıkar">×</button>` : ''}</div>`; }).join('')
        + (t.players.length < MAX_PLAYERS ? `<button class="add" data-addp="${i}">+ Oyuncu ekle</button>` : '') + '</section>').join('')
      + (draft.teams.length < MAX_TEAMS ? '<button class="add" id="tn-addt" type="button">+ Takım ekle</button>' : '')
      + '<p class="hint" id="tn-hint" role="alert"></p><button class="go" id="tn-draw" type="button">Kura çek</button></div>';
    root.querySelector('#tn-name').value = draft.name;
  }

  function draftError() {
    if (!draft.name.trim()) return 'Turnuvaya bir ad ver';
    if (draft.teams.length < MIN_TEAMS) return `En az ${MIN_TEAMS} takım olmalı`;
    if (draft.teams.some(t => !t.players.some(Boolean))) return 'Her takımda en az 1 oyuncu olmalı';
    return '';
  }

  const finalTeams = () => draft.teams.map(t => {
    const players = t.players.filter(Boolean);
    return { name: t.name.trim() || defaultName({ players }), players };
  });
  const draftTournament = () => ({ id: 'preview', name: draft.name.trim(), start_score: draft.start, final_best_of: draft.final, teams: finalTeams(), draw });

  function previewView() {
    const t = draftTournament();
    root.innerHTML = `<div class="tn scroll"><div class="tn-head"><div><h2 class="mh">${esc(t.name)}</h2><p class="sub">Kura sonucu · ${t.start_score} · Final ${t.final_best_of === 3 ? "3'te 2" : 'tek maç'}</p></div></div>`
      + bracketHtml(t, bracketState(t, []), true)
      + '<p class="au-err" id="tn-err" role="alert"></p>'
      + '<div class="acts"><button class="go" id="tn-go" type="button">Başlat</button><button class="ib" id="tn-redraw" type="button">Yeniden çek</button><button class="ib" id="tn-edit" type="button">Takımları düzenle</button></div></div>';
  }

  function openBuilder() {
    const box = openSheet();
    const sel = new Set(picked());
    let count = Math.max(MIN_TEAMS, draft.teams.length), kind = 'random';
    const ps = sync.data.players.filter(p => !p.deleted_at).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    box.innerHTML = '<h3>Takım kur</h3><div class="lbl" style="margin-top:0">Kim katılıyor?</div>'
      + `<div class="plist">${ps.map(p => `<button type="button" class="pk" data-who="${esc(p.id)}" aria-pressed="${sel.has(p.id)}">${avatarHtml(p, 'sm')}<span class="nm">${esc(p.name)}</span></button>`).join('') || '<p>Önce oyuncu ekle.</p>'}</div>`
      + '<div class="lbl">Takım sayısı</div><div class="row2"><button type="button" class="ib" data-cnt="-1" aria-label="Azalt">−</button><b class="num tn-cnt" id="tb-cnt"></b><button type="button" class="ib" data-cnt="1" aria-label="Artır">+</button></div>'
      + '<div class="lbl">Dağıtım</div><div class="chips"><button type="button" class="chip" data-mode="random" style="font-size:18px">Rastgele</button><button type="button" class="chip" data-mode="balanced" style="font-size:18px">Dengeli</button></div>'
      + '<p class="hint" id="tb-hint"></p><div class="mb"><button type="button" class="red" id="tb-ok">Kur</button><button type="button" data-close>Vazgeç</button></div>';
    const paint = () => {
      const n = sel.size;
      count = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, count));
      box.querySelector('#tb-cnt').textContent = count;
      for (const b of box.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === kind);
      let h = '';
      if (n < count) h = `En az ${count} oyuncu seç`;
      else if (n > count * MAX_PLAYERS) h = `${count} takıma en çok ${count * MAX_PLAYERS} oyuncu sığar`;
      box.querySelector('#tb-hint').textContent = h;
      box.querySelector('#tb-ok').disabled = !!h;
    };
    paint();
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.who) { const id = b.dataset.who; if (sel.has(id)) sel.delete(id); else sel.add(id); b.setAttribute('aria-pressed', String(sel.has(id))); paint(); return; }
      if (b.dataset.cnt) { count += +b.dataset.cnt; paint(); return; }
      if (b.dataset.mode) { kind = b.dataset.mode; paint(); return; }
      if (b.id === 'tb-ok' && !b.disabled) {
        const groups = buildTeams([...sel], count, kind, ratingsFrom(sync.data.matches));
        draft.teams = groups.map((g, i) => ({ name: draft.teams[i] ? draft.teams[i].name : '', players: g.slice(0, MAX_PLAYERS) }));
        closeSheet(); formView();
      }
    });
  }

  // ---- Sampiyon ----
  function championView() {
    const { tid } = ctx.params.champion;
    const t = sync.data.tournaments.find(x => x.id === tid);
    const champ = t ? bracketState(t, sync.data.matches).champion : null;
    if (champ === null) { mode = 'main'; paint(); return; }
    const tm = t.teams[champ];
    root.innerHTML = '<div class="champ" role="status"><div class="confetti" aria-hidden="true">'
      + Array.from({ length: 24 }, (_, i) => `<i style="--i:${i}"></i>`).join('') + '</div>'
      + '<h2>Şampiyon</h2><div class="champ-av">' + teamAvatars(tm, 'lg') + `</div><p class="champ-name num">${esc(tm.name)}</p><p class="sub">${esc(t.name)}</p>`
      + '<button type="button" class="go" id="tn-back-main">Turnuvaya dön</button></div>';
  }

  function paint() {
    if (!alive) return;
    if (mode === 'champion') championView();
    else if (mode === 'new') formView();
    else if (mode === 'preview') previewView();
    else mainView();
  }

  // ---- Eylemler ----
  async function createIt() {
    const t = draftTournament();
    try {
      await store.createTournament({ name: t.name, start_score: t.start_score, final_best_of: t.final_best_of, teams: t.teams, draw: t.draw });
    } catch (e) {
      const msg = e && e.code === 'conflict' ? 'Zaten aktif bir turnuva var.' : e && e.code === 'offline' ? 'Turnuva kurmak için internet gerekiyor.' : e && e.code === 'rate_limited' ? 'Çok fazla deneme oldu, birkaç dakika sonra tekrar dene.' : 'Turnuva kurulamadı.';
      root.querySelector('#tn-err').textContent = msg;
      if (e && e.code === 'conflict') { await sync.refresh(); mode = 'main'; draft = newDraft(); paint(); }
      return;
    }
    draft = newDraft(); draw = null; mode = 'main';
    await sync.refresh();
    paint();
  }

  function launch(slotId) {
    const t = active();
    const s = t && bracketState(t, sync.data.matches).rounds.flat().find(x => x.slot === slotId);
    if (!s || !s.playable) return;
    const g = ls.get('bust.game');
    if (g && g.screen === 'game') {
      modal('Devam eden maç var', 'Önce Oyna sekmesindeki maçı bitir ya da at.', [{ label: 'Tamam' }]);
      return;
    }
    // Oynatiyor kaydi arka planda: mac ekrani aga beklemeden acilir (basarisizlik onemsiz).
    Promise.resolve().then(() => store.claimSlot(t.id, slotId)).catch(() => {});
    startMatch(ctx, {
      start: t.start_score,
      teams: s.teams.map(ti => ({ name: t.teams[ti].name, players: t.teams[ti].players })),
      tournament: { id: t.id, slot: slotId, tteams: [s.teams[0], s.teams[1]] },
    });
  }

  // Turnuvayi yalniz kuran ya da yonetici iptal eder (sunucu da ayni kurali uygular).
  const canCancel = t => !!session && (t.created_by === session.userId || !!session.isAdmin);

  function cancelAsk(t) {
    modal('Turnuva iptal edilsin mi? Oynanan maçlar ligde kalır.', '', [
      { label: 'İptal et', cls: 'red', fn: async () => {
        try { await store.cancelTournament(t.id); } catch (e) {
          modal('İptal edilemedi', e && e.code === 'forbidden' ? 'Turnuvayı yalnız kuran kişi ya da yönetici iptal edebilir.' : e && e.code === 'offline' ? 'İptal için internet gerekiyor.' : e && e.code === 'rate_limited' ? 'Çok fazla deneme oldu, birkaç dakika sonra tekrar dene.' : 'Turnuva iptal edilemedi.', [{ label: 'Tamam' }]);
          return;
        }
        await sync.refresh(); paint();
      } },
      { label: 'Vazgeç' }]);
  }

  const onClick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (b.id === 'tn-new') { draft = newDraft(); mode = 'new'; paint(); return; }
    if (b.id === 'tn-back') { mode = 'main'; paint(); return; }
    if (b.id === 'tn-back-main') { mode = 'main'; paint(); return; }
    if (b.id === 'tn-menu') {
      const t = active();
      if (!t || !canCancel(t)) return;
      modal('Turnuva menüsü', '', [{ label: 'Turnuvayı iptal et', cls: 'red', fn: () => cancelAsk(t) }, { label: 'Vazgeç' }]);
      return;
    }
    if (d.startslot) {
      const s = d.startslot;
      const cl = claimOf(s);
      if (cl) {
        modal('Eşleşme oynanıyor', `${cl.username} oynatıyor. Yine de başlatılsın mı?`, [
          { label: 'Yine de başlat', cls: 'red', fn: () => launch(s) }, { label: 'Vazgeç' }]);
      } else launch(s);
      return;
    }
    if (mode === 'new') {
      if (d.start) { draft.start = +d.start; formView(); return; }
      if (d.final) { draft.final = +d.final; formView(); return; }
      if (d.rmt) { draft.teams.splice(+d.rmt, 1); formView(); return; }
      if (d.rmp) { const [i, j] = d.rmp.split('-').map(Number); const t = draft.teams[i]; if (t.players[j]) t.players[j] = null; else t.players.splice(j, 1); formView(); return; }
      if (d.addp) { draft.teams[+d.addp].players.push(null); formView(); return; }
      if (d.slot) {
        const [i, j] = d.slot.split('-').map(Number);
        pickPlayerSheet({ players: sync.data.players.filter(p => !p.deleted_at), exclude: [...picked()], onPick: id => { draft.teams[i].players[j] = id; formView(); } });
        return;
      }
      if (b.id === 'tn-addt') { draft.teams.push(newTeam()); formView(); return; }
      if (b.id === 'tn-build') { openBuilder(); return; }
      if (b.id === 'tn-draw') {
        const err = draftError();
        if (err) { root.querySelector('#tn-hint').textContent = err; return; }
        draw = makeDraw(draft.teams.length); mode = 'preview'; paint(); return;
      }
    }
    if (mode === 'preview') {
      if (b.id === 'tn-redraw') { draw = makeDraw(draft.teams.length); paint(); return; }
      if (b.id === 'tn-edit') { mode = 'new'; paint(); return; }
      if (b.id === 'tn-go') { b.disabled = true; createIt().finally(() => { b.disabled = false; }); return; }
    }
  };
  const onInput = e => {
    const el = e.target;
    if (el.id === 'tn-name') draft.name = el.value;
    else if (el.dataset.tteam !== undefined) draft.teams[+el.dataset.tteam].name = el.value;
    else if (el.id === 'tn-custom') {
      const v = parseInt(el.value.replace(/\D/g, ''), 10);
      if (v >= 2 && v <= 9999) draft.start = v;
      for (const c of root.querySelectorAll('[data-start]')) c.classList.toggle('on', +c.dataset.start === draft.start);
      el.classList.toggle('on', !PRESETS.includes(draft.start));
      el.setAttribute('aria-invalid', String(!(v >= 2 && v <= 9999) && el.value !== ''));
    }
  };
  // Gecersiz sayi alanda kalmasin: odak cikinca gecerli degere don.
  const onChange = e => {
    if (e.target.id !== 'tn-custom') return;
    e.target.value = PRESETS.includes(draft.start) ? '' : String(draft.start);
    e.target.setAttribute('aria-invalid', 'false');
  };
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);

  // Maclar ve oynatiyor kayitlari degisince bagli gorunumleri tazele (form yazarken dokunma).
  const unsub = sync.onChange(() => { if (mode === 'main') paint(); });
  paint();
  sync.refresh();
  return () => { alive = false; unsub(); closeSheet(); root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); };
}
