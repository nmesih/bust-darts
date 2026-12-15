// Oyna sekmesi: oyuncu secici, takim kurucu, mac ve sonuc ekranlari.
import {COL,TX,$,esc,ls,buzz,uuid,sameName,normalizeName,validPlayerName} from '../util.js';
import {canThrow,newGame,submit as engineSubmit,undo as engineUndo,toMatchRecord,remapGamePlayer,remapSetupPlayer} from '../game.js';
import {buildTeams,ratingsFrom} from '../teams.js';
import {avatarHtml,randomAvatar} from '../avatars.js';
import {avatarPicker} from './auth.js';
import {modal,flash} from './shell.js';
const PRESETS=[201,301,501,701];
const MAX_TEAMS=4,MAX_PLAYERS=4;
const SETUP_KEY='bust.setup',GAME_KEY='bust.game';

const newTeam=()=>({name:'',players:[null,null]});
const defaultCfg=()=>({start:301,teams:[newTeam(),newTeam()]});

// Mac baslatir ve oyna sekmesini yeniden cizdirir. teams: [{name, players:[playerId]}].
export function startMatch(ctx,{start,teams,tournament,starter=0}){
  const byId=new Map(ctx.sync.data.players.map(p=>[p.id,p]));
  const gt=teams.map(t=>{
    const players=t.players.map(id=>({id,name:byId.get(id)?.name||'Oyuncu'}));
    return {name:(t.name||'').trim()||players.map(p=>p.name).join(' & '),players};
  });
  const S=newGame(start,gt,starter);
  S.recId=null;
  if(tournament)S.tournament=tournament;
  ls.set(GAME_KEY,S);
  ctx.go('play');
}

const pickRow=(p,disabled)=>`<button type="button" class="pk" data-pick="${esc(p.id)}" ${disabled?'disabled':''}>${avatarHtml(p,'sm')}<span class="nm">${esc(p.name)}</span></button>`;

// Bagimsiz oyuncu secici (Ben ekrani yonetici araclari): arama + liste, ayni #sheet gorunumu.
export function pickPlayerSheet({players,exclude=[],title='Oyuncu seç',onPick}){
  const el=document.createElement('div');
  el.id='sheet';el.className='modal sheet';
  el.innerHTML=`<div class="box" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><input class="t" id="ps" placeholder="Ara" aria-label="Oyuncu ara" autocomplete="off"><div class="plist" id="plist"></div><div class="mb"><button type="button" data-close>Vazgeç</button></div></div>`;
  const close=()=>el.remove();
  const list=el.querySelector('#plist'),inp=el.querySelector('#ps');
  const draw=()=>{
    const q=normalizeName(inp.value||'');
    const ps=players.filter(p=>!q||normalizeName(p.name).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'tr'));
    list.innerHTML=ps.map(p=>pickRow(p,exclude.includes(p.id))).join('')||'<p>Kimse bulunamadı.</p>';
  };
  draw();
  el.addEventListener('input',draw);
  el.addEventListener('click',e=>{
    if(e.target===el||e.target.closest('[data-close]')){close();return}
    const b=e.target.closest('[data-pick]');
    if(b&&!b.disabled){close();onPick(b.dataset.pick)}
  });
  document.body.append(el);
  inp.focus();
}

export function renderPlay(app,ctx){
  const sync=ctx.sync;
  const livePlayers=()=>sync.data.players.filter(p=>!p.deleted_at);
  const byId=id=>sync.data.players.find(p=>p.id===id);
  const av=id=>{const p=byId(id);return p?avatarHtml(p,'sm'):''};

  let cfg=loadCfg();
  let S=null,entry='',wl=null,lastBuild=null,unsub=()=>{};

  function loadCfg(){
    const c=ls.get(SETUP_KEY);
    if(!c||!Array.isArray(c.teams)||!c.teams.length)return defaultCfg();
    const ok=new Set(sync.data.players.filter(p=>!p.deleted_at).map(p=>p.id));
    const seen=new Set();
    const teams=c.teams.slice(0,MAX_TEAMS).map(t=>({
      name:typeof t.name==='string'?t.name:'',
      players:(Array.isArray(t.players)?t.players:[]).slice(0,MAX_PLAYERS).map(id=>(ok.has(id)&&!seen.has(id)&&seen.add(id))?id:null),
    }));
    for(const t of teams)if(!t.players.length)t.players.push(null);
    while(teams.length<2)teams.push(newTeam());
    return {start:Number.isInteger(c.start)&&c.start>=2?c.start:301,teams};
  }

  const saveCfg=()=>ls.set(SETUP_KEY,cfg);
  const save=()=>ls.set(GAME_KEY,S);
  async function wake(){try{if('wakeLock' in navigator&&!wl){wl=await navigator.wakeLock.request('screen');wl.addEventListener('release',()=>{wl=null})}}catch(e){}}
  const picked=()=>new Set(cfg.teams.flatMap(t=>t.players.filter(Boolean)));
  const addGuest=pl=>{const p=sync.addPlayer(pl);sync.flush().catch(()=>{});return p};
  const nameOf=id=>byId(id)?.name||'Oyuncu';
  const teamLabel=(t,i)=>(t.name||'').trim()||t.players.filter(Boolean).map(nameOf).join(' & ')||`Takım ${i+1}`;

  function board(){
    const P=(r,a)=>(r*Math.cos(a)).toFixed(2)+','+(r*Math.sin(a)).toFixed(2);
    const seg=(r1,r2,a1,a2,f)=>`<path d="M${P(r2,a1)}A${r2} ${r2} 0 0 1 ${P(r2,a2)}L${P(r1,a2)}A${r1} ${r1} 0 0 0 ${P(r1,a1)}Z" fill="${f}"/>`;
    let s='';
    for(let i=0;i<20;i++){
      const a1=(i*18-99)*Math.PI/180,a2=a1+Math.PI/10,ev=i%2===0;
      const one=ev?'#1b1b1b':'#e9dcbc',ring=ev?'#e2392d':'#1fa35b';
      s+=seg(92,100,a1,a2,ring)+seg(62,92,a1,a2,one)+seg(55,62,a1,a2,ring)+seg(15,55,a1,a2,one);
    }
    return `<svg class="board" viewBox="-124 -124 248 248" aria-hidden="true">
    <circle r="120" fill="#070908"/><circle r="120" fill="none" stroke="#2e3a35" stroke-width="2"/>
    <g stroke="#8d938f" stroke-width=".6">${s}<circle r="15" fill="#1fa35b"/><circle r="6.5" fill="#e2392d"/></g>
    <g class="dart"><path d="M4,-60 L17,-72" stroke="#cfd5d2" stroke-width="1.6"/>
    <path d="M15,-70 L40,-95" stroke="#2b2f2d" stroke-width="7" stroke-linecap="round"/>
    <path d="M38,-93 L62,-117" stroke="#9aa39e" stroke-width="2.4"/>
    <path d="M56,-111 L80,-112 L68,-100 Z M56,-111 L55,-135 L67,-123 Z" fill="#e2392d"/></g></svg>`;
  }


  function orderText(){
    const T=cfg.teams.map(t=>t.players.filter(Boolean));
    const max=Math.max(1,...T.map(t=>t.length)),out=[];
    for(let k=0;k<Math.min(T.length*max,8);k++){
      const ti=k%T.length,t=T[ti];
      if(!t.length){out.push(`<b>Takım ${ti+1}</b>`);continue}
      out.push(`<b>${esc(nameOf(t[Math.floor(k/T.length)%t.length]))}</b>`);
    }
    return 'Atış sırası: '+out.join(' → ')+(T.length*max>8?' …':'')+', sonra başa döner.';
  }

  // ---- Alt sayfa (secici, yeni oyuncu, takim kurucu) ----
  let sheetEl=null;
  function closeSheet(){if(sheetEl){sheetEl.remove();sheetEl=null}}
  function openSheet(){
    closeSheet();
    sheetEl=document.createElement('div');
    sheetEl.id='sheet';sheetEl.className='modal sheet';
    sheetEl.innerHTML='<div class="box" role="dialog" aria-modal="true"></div>';
    sheetEl.addEventListener('click',e=>{if(e.target===sheetEl||e.target.closest('[data-close]'))closeSheet()});
    document.body.append(sheetEl);
    return sheetEl.firstElementChild;
  }

  const legacySuggestions=()=>{
    const c=ls.get('dart.cfg'),out=[];
    if(!c||!Array.isArray(c.teams))return out;
    for(const t of c.teams)for(const n of Array.isArray(t.players)?t.players:[]){
      if(typeof n!=='string'||!validPlayerName(n))continue;
      const name=n.trim();
      if(livePlayers().some(p=>sameName(p.name,name))||out.some(o=>sameName(o,name)))continue;
      out.push(name);
    }
    return out;
  };

  function openPicker(onPick){
    const box=openSheet();
    box.innerHTML=`<h3>Oyuncu seç</h3><input class="t" id="ps" placeholder="Ara" aria-label="Oyuncu ara" autocomplete="off"><div class="plist" id="plist"></div>
      <div class="mb"><button type="button" data-new>+ Yeni oyuncu</button><button type="button" data-close>Vazgeç</button></div>`;
    const used=picked(),sugg=legacySuggestions();
    const draw=()=>{
      const q=normalizeName($('#ps').value||'');
      const match=n=>!q||normalizeName(n).includes(q);
      const sg=sugg.filter(match);
      const ps=livePlayers().filter(p=>match(p.name)).sort((a,b)=>a.name.localeCompare(b.name,'tr'));
      $('#plist').innerHTML=(sg.length?`<div class="sec">Öneriler</div>${sg.map(n=>`<button type="button" class="pk" data-sug="${esc(n)}"><span class="nm">${esc(n)}</span></button>`).join('')}<div class="sec">Oyuncular</div>`:'')
        +ps.map(p=>pickRow(p,used.has(p.id))).join('')
        +(!ps.length&&!sg.length?'<p>Kimse bulunamadı.</p>':'');
    };
    draw();
    box.addEventListener('input',e=>{if(e.target.id==='ps')draw()});
    box.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.pick){closeSheet();onPick(b.dataset.pick);return}
      if(b.dataset.sug){
        const p=addGuest({name:b.dataset.sug.trim(),...randomAvatar()});
        closeSheet();onPick(p.id);return;
      }
      if('new' in b.dataset)openNewPlayer(onPick);
    });
    $('#ps').focus();
  }

  function openNewPlayer(onPick){
    const box=openSheet();
    let av=randomAvatar();
    box.innerHTML=`<h3>Yeni oyuncu</h3><input class="t" id="np-name" maxlength="20" placeholder="Ad" aria-label="Oyuncu adı" autocomplete="off"><div id="np-av"></div>
      <p class="au-err" id="np-err" role="alert"></p><div class="mb"><button type="button" class="red" id="np-ok">Ekle</button><button type="button" data-close>Vazgeç</button></div>`;
    box.querySelector('#np-av').append(avatarPicker({current:av,onPick:a=>{av=a}}));
    const err=t=>{$('#np-err').textContent=t};
    $('#np-ok').addEventListener('click',()=>{
      const name=$('#np-name').value.trim();
      if(!validPlayerName(name)){err('Geçerli bir ad yaz (en çok 20 karakter)');return}
      if(livePlayers().some(p=>sameName(p.name,name))){err('Bu isimde bir oyuncu var');return}
      const p=addGuest({name,emoji:av.emoji,color:av.color});
      closeSheet();onPick(p.id);
    });
    $('#np-name').focus();
  }

  function openBuilder(){
    const box=openSheet();
    const used=picked();
    const sel=new Set(used);
    let count=2,mode=lastBuild?lastBuild.mode:'random';
    const ps=livePlayers().sort((a,b)=>a.name.localeCompare(b.name,'tr'));
    box.innerHTML=`<h3>Takım kur</h3><div class="lbl" style="margin-top:0">Bugün kim var?</div>
      <div class="plist">${ps.map(p=>`<button type="button" class="pk" data-who="${esc(p.id)}" aria-pressed="${sel.has(p.id)}">${avatarHtml(p,'sm')}<span class="nm">${esc(p.name)}</span></button>`).join('')||'<p>Önce oyuncu ekle.</p>'}</div>
      <div class="lbl">Takım sayısı</div><div class="chips" id="tb-n"></div>
      <div class="lbl">Dağıtım</div><div class="chips"><button type="button" class="chip ${mode==='random'?'on':''}" data-mode="random" style="font-size:18px">Rastgele</button><button type="button" class="chip ${mode==='balanced'?'on':''}" data-mode="balanced" style="font-size:18px">Dengeli</button></div>
      <p class="hint" id="tb-hint"></p>
      <div class="mb"><button type="button" class="red" id="tb-ok">Kur</button><button type="button" data-close>Vazgeç</button></div>`;
    const paint=()=>{
      const n=sel.size,min=Math.max(2,Math.ceil(n/MAX_PLAYERS));
      if(count<min)count=min;
      if(count>Math.min(MAX_TEAMS,Math.max(n,2)))count=Math.min(MAX_TEAMS,Math.max(n,2));
      $('#tb-n').innerHTML=[2,3,4].map(k=>`<button type="button" class="chip num ${count===k?'on':''}" data-tn="${k}">${k}</button>`).join('');
      for(const b of box.querySelectorAll('[data-mode]'))b.classList.toggle('on',b.dataset.mode===mode);
      let h='';
      if(n<count)h=`En az ${count} oyuncu seç`;
      else if(n>count*MAX_PLAYERS)h=`${count} takıma en çok ${count*MAX_PLAYERS} oyuncu sığar`;
      $('#tb-hint').textContent=h;$('#tb-ok').disabled=!!h;
    };
    paint();
    box.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.who){const id=b.dataset.who;if(sel.has(id))sel.delete(id);else sel.add(id);b.setAttribute('aria-pressed',String(sel.has(id)));paint();return}
      if(b.dataset.tn){count=+b.dataset.tn;paint();return}
      if(b.dataset.mode){mode=b.dataset.mode;paint();return}
      if(b.id==='tb-ok'&&!b.disabled){lastBuild={ids:[...sel],count,mode};closeSheet();applyBuild()}
    });
  }

  function applyBuild(){
    const {ids,count,mode}=lastBuild;
    const groups=buildTeams(ids,count,mode,ratingsFrom(sync.data.matches));
    cfg.teams=groups.map((g,i)=>({name:cfg.teams[i]?cfg.teams[i].name:'',players:g.slice(0,MAX_PLAYERS)}));
    saveCfg();renderSetup();
  }

  // ---- Kurulum ----
  function slotHtml(i,j,id){
    const p=id&&byId(id);
    return `<div class="trow"><button type="button" class="slot ${p?'':'empty'}" data-slot="${i}-${j}" aria-label="Oyuncu ${j+1} seç">${p?`${avatarHtml(p,'sm')}<span class="nm">${esc(p.name)}</span>`:`<span class="nm">Oyuncu seç</span>`}</button>${p||cfg.teams[i].players.length>1?`<button class="x" data-rmp="${i}-${j}" aria-label="Oyuncuyu çıkar">×</button>`:''}</div>`;
  }

  function renderSetup(){
    const custom=!PRESETS.includes(cfg.start);
    app.innerHTML=`<div class="scroll">
    <header class="hero"><div><h1>Bust</h1><p>Dart skor tablosu. Kaçtan düşeceğinizi seç, takımları kur. Her turda üç dartın toplamını gir, gerisini ben hesaplarım.</p></div>${board()}</header>
    <div class="lbl">Kaçtan düşülecek?</div>
    <div class="chips">${PRESETS.map(n=>`<button class="chip num ${cfg.start===n?'on':''}" data-start="${n}">${n}</button>`).join('')}<input class="chip ${custom?'on':''}" id="custom" inputmode="numeric" placeholder="Başka" aria-label="Başka bir başlangıç sayısı" value="${custom?cfg.start:''}"></div>
    <div class="lbl">Takımlar ve oyuncular</div>
    <div class="row2"><button class="ib" id="tb" type="button">Takım kur</button>${lastBuild?'<button class="ib" id="reshuffle" type="button">Yeniden karıştır</button>':''}</div>
    <div style="height:10px"></div>
    ${cfg.teams.map((t,i)=>`<section class="team" style="--c:${COL[i]}">
      <div class="trow"><span class="dot"></span><input class="t tn" id="tn${i}" data-tn="${i}" value="${esc(t.name)}" placeholder="${esc(teamLabel({name:'',players:t.players},i))}" aria-label="Takım ${i+1} adı" autocomplete="off">${cfg.teams.length>2?`<button class="x" data-rmt="${i}" aria-label="Takımı çıkar">×</button>`:''}</div>
      ${t.players.map((id,j)=>slotHtml(i,j,id)).join('')}
      ${t.players.length<MAX_PLAYERS?`<button class="add" data-addp="${i}">+ Oyuncu ekle</button>`:''}
    </section>`).join('')}
    ${cfg.teams.length<MAX_TEAMS?`<button class="add" id="addt">+ Takım ekle</button>`:''}
    <div class="order" id="order">${orderText()}</div>
    <p class="hint" id="hint" role="alert"></p>
    <button class="go" id="go" style="margin-top:6px">${cfg.start}'den başlat</button>
    </div>`;
  }

  function setupError(){
    if(cfg.teams.length<2)return 'En az 2 takım olmalı';
    if(cfg.teams.some(t=>!t.players.some(Boolean)))return 'Her takımda en az 1 oyuncu olmalı';
    return '';
  }

  function tryStart(){
    const e=setupError();
    if(e){
      const h=$('#hint');h.textContent=e;
      const g=$('#go');g.classList.remove('shk');void g.offsetWidth;g.classList.add('shk');buzz(60);return;
    }
    cfg.teams.forEach(t=>{t.players=t.players.filter(Boolean)});
    saveCfg();
    startMatch(ctx,{start:cfg.start,teams:cfg.teams.map(t=>({name:t.name,players:t.players}))});
  }

  function loadGame(S0){S=S0;if(!Array.isArray(S.hist))S.hist=[];entry='';render();wake()}

  // ---- Mac ----
  function renderGame(){
    const t=S.teams[S.ti],p=t.players[t.pi];
    const last=S.log.slice(-3).reverse().map(e=>{const pl=S.teams[e.t].players[e.p];return `<span class="lg ${e.bust?'b':''}">${esc(pl.name)} <b>${e.v}</b></span>`}).join('');
    app.innerHTML=`<div class="top"><span class="meta"><b>${S.start}</b> · ${S.round}. tur</span><div class="tools"><button class="ib" id="undo" ${S.hist.length?'':'disabled'}>Geri al</button><button class="ib" id="menu">Menü</button></div></div>
    <div class="teams ${S.teams.length>2?'many':''}">${S.teams.map((tm,i)=>`<section class="tc ${i===S.ti?'act':''} ${tm.rem<=180?'out':''}" style="--c:${COL[tm.c]}">
      <h2><span class="dot"></span>${esc(tm.name)}</h2><div class="rem num">${tm.rem}</div>
      ${tm.players.map((pl,j)=>`<div class="pl avs ${i===S.ti&&j===tm.pi?'on':''}"><span>${av(pl.id)}${esc(pl.name)}</span><b>${pl.total}</b></div>`).join('')}</section>`).join('')}</div>
    <div class="turn avs" style="--c:${COL[t.c]}"><div><div class="who">${av(p.id)}${esc(p.name)}</div><div class="sub">${esc(t.name)} atıyor</div></div><div class="logs">${last}</div></div>
    <div class="entry" id="entry"><span class="val num" id="val"></span><span class="pre" id="pre"></span></div>
    <div class="quick"><button class="qk" data-q="0">Iska · 0</button>${t.rem<=180&&canThrow(t.rem)?`<button class="qk fin" data-q="${t.rem}">Tam ${t.rem} ile bitir</button>`:''}</div>
    <div class="pad">${[1,2,3,4,5,6,7,8,9].map(n=>`<button class="k" data-k="${n}">${n}</button>`).join('')}<button class="k del" data-k="del" aria-label="Sil">⌫</button><button class="k" data-k="0">0</button><button class="k ok" data-k="ok">Gir</button></div>`;
    updEntry();
  }

  function updEntry(){
    const el=$('#entry');if(!el)return;
    const t=S.teams[S.ti],v=+entry,val=$('#val'),pre=$('#pre');
    el.classList.remove('bust','fin');
    val.textContent=entry||'0';val.classList.toggle('ph',!entry);
    if(!entry)pre.innerHTML=`Kalan<span class="big">${t.rem}</span>`;
    else if(v>180){el.classList.add('bust');pre.innerHTML=`Olmaz<span class="big">en çok 180</span>`}
    else if(!canThrow(v)){el.classList.add('bust');pre.innerHTML=`Bu skor<span class="big">üç dartla atılamaz</span>`}
    else if(v>t.rem){el.classList.add('bust');pre.innerHTML=`Kalan ${t.rem}<span class="big">Bust olur</span>`}
    else if(v===t.rem){el.classList.add('fin');pre.innerHTML=`Tam sıfır<span class="big">Bitiriyor!</span>`}
    else pre.innerHTML=`Kalacak<span class="big">${t.rem-v}</span>`;
  }

  function shake(){const e=$('#entry');e.classList.remove('err');void e.offsetWidth;e.classList.add('err');buzz(60)}

  // Mac bitti: kaydi kur, gonderim sirasina at (ag beklenmez), kaydi ust katmana bildir.
  function finalize(){
    if(!S.recId)S.recId=uuid();
    const t=S.tournament;
    const rec=toMatchRecord(S,{id:S.recId,playedAt:new Date().toISOString(),createdBy:ctx.session.userId,
      tournamentId:t?t.id:null,tournamentSlot:t?t.slot:null,tteams:t?t.tteams:null});
    sync.finishMatch(rec);
    sync.flush().catch(()=>{});
    save();
    if(ctx.onMatchEnd)ctx.onMatchEnd(rec);
  }

  function submit(v){
    if(!S||S.screen!=='game'||!Number.isInteger(v))return;
    const r=engineSubmit(S,v);
    if(r==='invalid'){shake();return}
    if(r==='bust'){
      const e=S.log[S.log.length-1],t=S.teams[e.t],p=t.players[e.p],nx=S.teams[S.ti];
      flash('BUST',`${p.name} ${v} attı, ${t.rem} lazımdı. Sıra ${nx.name} takımında.`);buzz([90,60,90]);
    }
    entry='';
    if(r==='win'){finalize();buzz([60,40,60,40,200])}else save();
    render();
  }

  function undo(){
    const wasEnd=S.screen==='end',recId=S.recId,tour=S.tournament;
    const prev=engineUndo(S);
    if(!prev)return;
    if(wasEnd&&recId){sync.retractMatch(recId);sync.flush().catch(()=>{})}
    prev.recId=recId||null;if(tour)prev.tournament=tour;
    S=prev;entry='';save();render();
  }

  const saveText=()=>{
    const st=sync.statusOf(S.recId);
    return st==='sent'?'Kaydedildi ✓':st==='failed'?'Gönderilemedi, sunucu kabul etmedi':'Gönderilmeyi bekliyor';
  };

  function renderEnd(){
    const w=S.teams[S.winner],last=S.log[S.log.length-1],wp=w.players[last.p];
    const all=S.teams.flatMap(t=>t.players.map(p=>({...p,team:t.name})));
    const mvp=all.reduce((a,b)=>b.total>a.total?b:a,all[0]);
    app.innerHTML=`<div class="scroll end">
    <section class="win" style="--c:${COL[w.c]};--tx:${TX[w.c]}"><div class="wl">Kazanan</div><div class="wn num">${esc(w.name)}</div>
    <p>${esc(wp.name)} son turda tam ${last.v} atıp sıfırladı. Oyun ${S.round}. turda bitti.</p></section>
    <p class="svs" id="sv" role="status">${saveText()}</p>
    <p class="mvp avs">En çok katkı: ${av(mvp.id)}<b>${esc(mvp.name)}</b> (${esc(mvp.team)}), ${mvp.total} puan.</p>
    ${S.teams.map(tm=>`<section class="st avs" style="--c:${COL[tm.c]}"><h3><span class="dot"></span>${esc(tm.name)}<span class="r">${tm.rem?`${tm.rem} kaldı`:'bitirdi'}</span></h3>
      <div class="sr hd"><span>Oyuncu</span><span>Katkı</span><span>Ort.</span><span>En iyi</span><span>Bust</span></div>
      ${tm.players.map(pl=>`<div class="sr"><span class="nm">${av(pl.id)}${esc(pl.name)}<i class="bar"><i style="width:${Math.min(100,Math.round(pl.total/S.start*100))}%"></i></i></span><b>${pl.total}</b><span>${pl.turns?Math.round(pl.total/pl.turns):0}</span><span>${pl.best}</span><span>${pl.busts}</span></div>`).join('')}
    </section>`).join('')}
    <div class="acts">${S.tournament?'':'<button class="go" id="rematch">Rövanş</button>'}<button class="ib" id="newg">Takımları değiştir</button><button class="ib" id="undo">Son turu geri al</button></div>
    </div>`;
  }

  function render(){ctx.setChromeHidden(!!S&&S.screen==='game');if(!S||S.screen==='setup')renderSetup();else if(S.screen==='game')renderGame();else renderEnd()}

  function press(k){
    if(k==='del'){entry=entry.slice(0,-1);updEntry();return}
    if(k==='ok'){if(entry==='')return;submit(+entry);return}
    if(entry.length>=3)return;
    entry=entry==='0'?k:entry+k;updEntry();
  }

  const sameTeams=()=>S.teams.map(t=>({name:t.name,players:t.players.map(p=>p.id)}));
  const restart=starter=>startMatch(ctx,{start:S.start,teams:sameTeams(),tournament:S.tournament,starter});
  const toSetup=()=>{localStorage.removeItem(GAME_KEY);S=null;render()};

  app.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;const d=b.dataset;
    if(d.start){cfg.start=+d.start;saveCfg();renderSetup();return}
    if(d.rmt){cfg.teams.splice(+d.rmt,1);saveCfg();renderSetup();return}
    if(d.rmp){
      const[i,j]=d.rmp.split('-').map(Number),t=cfg.teams[i];
      if(t.players[j]||t.players.length<=1)t.players[j]=null;else t.players.splice(j,1);
      saveCfg();renderSetup();return;
    }
    if(d.addp){const t=cfg.teams[+d.addp];t.players.push(null);saveCfg();renderSetup();return}
    if(d.slot){
      const[i,j]=d.slot.split('-').map(Number);
      openPicker(id=>{cfg.teams[i].players[j]=id;saveCfg();renderSetup()});return;
    }
    if(b.id==='addt'){cfg.teams.push(newTeam());saveCfg();renderSetup();return}
    if(b.id==='tb'){openBuilder();return}
    if(b.id==='reshuffle'){applyBuild();return}
    if(b.id==='go'){tryStart();return}
    if(d.k){press(d.k);wake();return}
    if(d.q!==undefined){entry='';submit(+d.q);return}
    if(b.id==='undo'){undo();return}
    if(b.id==='menu'){modal('Oyun menüsü','Skorlar kayıtlı, sayfayı kapatsan da kaldığın yerden devam edersin.',[
      {label:'Aynı takımlarla baştan başlat',fn:()=>restart(S.starter)},
      {label:'Oyunu bitir, takımları değiştir',cls:'red',fn:toSetup},
      {label:'Vazgeç'}]);return}
    if(b.id==='rematch'){restart((S.starter+1)%S.teams.length);return}
    if(b.id==='newg'){toSetup();return}
  });

  app.addEventListener('input',e=>{
    const el=e.target,d=el.dataset;
    if(el.id==='custom'){
      const v=parseInt(el.value.replace(/\D/g,''),10);
      const okv=v>=2&&v<=9999;
      if(okv){cfg.start=v;saveCfg()}
      el.setAttribute('aria-invalid',String(!okv&&el.value!==''));
      document.querySelectorAll('[data-start]').forEach(c=>c.classList.toggle('on',+c.dataset.start===cfg.start));
      el.classList.toggle('on',!PRESETS.includes(cfg.start));
      $('#go').textContent=`${cfg.start}'den başlat`;return;
    }
    if(d.tn!==undefined)cfg.teams[+d.tn].name=el.value;
    else return;
    saveCfg();
  });

  // Gecersiz sayi alanda kalmasin: odak cikinca gecerli degere don.
  app.addEventListener('change',e=>{
    if(e.target.id!=='custom')return;
    e.target.value=PRESETS.includes(cfg.start)?'':String(cfg.start);
    e.target.setAttribute('aria-invalid','false');
  });

  const onKey=e=>{
    if(!S||S.screen!=='game'||e.target.tagName==='INPUT'||!$('#modal').hidden)return;
    if((e.metaKey||e.ctrlKey)&&e.key==='z'){undo();e.preventDefault();return}
    if(/^[0-9]$/.test(e.key))press(e.key);
    else if(e.key==='Backspace')press('del');
    else if(e.key==='Enter'){press('ok');e.preventDefault()}
  };
  document.addEventListener('keydown',onKey);

  const onVis=()=>{if(document.visibilityState==='visible'&&S&&S.screen==='game')wake()};
  document.addEventListener('visibilitychange',onVis);

  // Sonuc ekraninda kayit durumu, kuyruk degisince guncellenir.
  const offChange=sync.onChange(()=>{const el=$('#sv');if(el&&S&&S.screen==='end')el.textContent=saveText()});
  // Cevrimdisi misafir sunucudaki oyuncuyla birlesince bellekteki oyun ve secimler yeni kimlige gecer.
  const offRemap=sync.onRemap((from,to)=>{
    if(S)remapGamePlayer(S,from,to);
    remapSetupPlayer(cfg,from,to);
    if(S&&S.screen!=='setup')save();
    saveCfg();
  });
  unsub=()=>{offChange();offRemap()};

  // ---- Eski surumden yarim mac ----
  function mapLegacy(old){
    const used=new Set(),map=new Map();
    const resolve=name=>{
      let p=livePlayers().find(x=>sameName(x.name,name)&&!used.has(x.id));
      if(!p){
        let n=String(name).trim();if(!validPlayerName(n))n=[...n].slice(0,20).join('').trim()||'Misafir';
        if(livePlayers().some(x=>sameName(x.name,n)))n=[...n].slice(0,17).join('')+' 2';
        p=addGuest({name:n,...randomAvatar()});
      }
      used.add(p.id);return p;
    };
    let hist=(old.hist||[]).slice();
    for(const t of old.teams)for(const pl of t.players){
      const oldId=pl.id||uuid(),p=resolve(pl.name);
      map.set(oldId,p.id);
      hist=hist.map(h=>typeof h==='string'?h.split(oldId).join(p.id):h);
      pl.id=p.id;pl.name=p.name;
    }
    old.hist=hist;delete old.recId;
    return old;
  }

  function checkLegacy(){
    const g=ls.get('dart.game');
    if(!g)return;
    const playable=g.screen==='game'&&Array.isArray(g.teams)&&g.teams.every(t=>t&&Array.isArray(t.players)&&t.players.length);
    if(!playable||(S&&S.screen==='game')){localStorage.removeItem('dart.game');return}
    modal('Eski sürümden yarım maç var','Önceki sürümden bitmemiş bir maç kalmış. Devam edip bitirebilir ya da atabilirsin.',[
      {label:'Bitir',fn:()=>{const s=mapLegacy(g);localStorage.removeItem('dart.game');ls.set(GAME_KEY,s);loadGame(s)}},
      {label:'At',cls:'red',fn:()=>localStorage.removeItem('dart.game')}]);
  }

  const cur=ls.get(GAME_KEY);
  if(cur&&cur.screen&&Array.isArray(cur.teams)&&cur.screen!=='setup')S=cur;
  if(S&&!Array.isArray(S.hist))S.hist=[];
  render();
  checkLegacy();
  if(S&&S.screen==='game')wake();
  return()=>{
    document.removeEventListener('keydown',onKey);document.removeEventListener('visibilitychange',onVis);
    unsub();closeSheet();if(wl){wl.release().catch(()=>{});wl=null}
  };
}
