// Oyna sekmesi: kurulum, mac ve sonuc ekranlari (eski index.html kodu, davranis ayni; Gorev 10 yeniden yazar).
import {COL,TX,$,esc,ls,buzz,uuid} from '../util.js';
import {newGame,submit as engineSubmit,undo as engineUndo} from '../game.js';
import {modal,flash} from './shell.js';
const PRESETS=[201,301,501,701];

export function renderPlay(app,ctx){
  let cfg=ls.get('dart.cfg');
  if(!cfg||!Array.isArray(cfg.teams))cfg={start:301,teams:[{name:'Takım 1',players:['','']},{name:'Takım 2',players:['','']}]};
  let S=null,entry='',wl=null;

  const saveCfg=()=>ls.set('dart.cfg',cfg);
  const save=()=>ls.set('dart.game',S);
  async function wake(){try{if('wakeLock' in navigator&&!wl){wl=await navigator.wakeLock.request('screen');wl.addEventListener('release',()=>{wl=null})}}catch(e){}}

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
    const T=cfg.teams,max=Math.max(...T.map(t=>t.players.length)),out=[];
    for(let k=0;k<Math.min(T.length*max,8);k++){
      const ti=k%T.length,t=T[ti],pj=Math.floor(k/T.length)%t.players.length;
      out.push(`<b>${esc(t.players[pj].trim()||`Oyuncu ${pj+1}`)}</b>`);
    }
    return 'Atış sırası: '+out.join(' → ')+(T.length*max>8?' …':'')+', sonra başa döner.';
  }

  function renderSetup(){
    const custom=!PRESETS.includes(cfg.start);
    app.innerHTML=`<div class="scroll">
    <header class="hero"><div><h1>Bust</h1><p>Dart skor tablosu. Kaçtan düşeceğinizi seç, takımları kur. Her turda üç dartın toplamını gir, gerisini ben hesaplarım.</p></div>${board()}</header>
    <div class="lbl">Kaçtan düşülecek?</div>
    <div class="chips">${PRESETS.map(n=>`<button class="chip num ${cfg.start===n?'on':''}" data-start="${n}">${n}</button>`).join('')}<input class="chip ${custom?'on':''}" id="custom" inputmode="numeric" placeholder="Başka" aria-label="Başka bir başlangıç sayısı" value="${custom?cfg.start:''}"></div>
    <div class="lbl">Takımlar ve oyuncular</div>
    ${cfg.teams.map((t,i)=>`<section class="team" style="--c:${COL[i]}">
      <div class="trow"><span class="dot"></span><input class="t tn" id="tn${i}" data-tn="${i}" value="${esc(t.name)}" aria-label="Takım ${i+1} adı" autocomplete="off">${cfg.teams.length>2?`<button class="x" data-rmt="${i}" aria-label="Takımı çıkar">×</button>`:''}</div>
      ${t.players.map((p,j)=>`<div class="trow"><input class="t" id="p${i}-${j}" data-p="${i}-${j}" value="${esc(p)}" placeholder="Oyuncu ${j+1}" aria-label="Oyuncu ${j+1}" autocomplete="off" enterkeyhint="next">${t.players.length>1?`<button class="x" data-rmp="${i}-${j}" aria-label="Oyuncuyu çıkar">×</button>`:''}</div>`).join('')}
      ${t.players.length<4?`<button class="add" data-addp="${i}">+ Oyuncu ekle</button>`:''}
    </section>`).join('')}
    ${cfg.teams.length<4?`<button class="add" id="addt">+ Takım ekle</button>`:''}
    <div class="order" id="order">${orderText()}</div>
    <button class="go" id="go">${cfg.start}'den başlat</button>
    </div>`;
  }

  function startGame(starter){
    const teams=cfg.teams.map((t,i)=>({name:t.name.trim()||`Takım ${i+1}`,
      players:t.players.map((p,j)=>({id:uuid(),name:p.trim()||`Oyuncu ${j+1}`}))}));
    S=newGame(cfg.start,teams,starter);
    entry='';save();render();wake();
  }

  function renderGame(){
    const t=S.teams[S.ti],p=t.players[t.pi];
    const last=S.log.slice(-3).reverse().map(e=>{const pl=S.teams[e.t].players[e.p];return `<span class="lg ${e.bust?'b':''}">${esc(pl.name)} <b>${e.v}</b></span>`}).join('');
    app.innerHTML=`<div class="top"><span class="meta"><b>${S.start}</b> · ${S.round}. tur</span><div class="tools"><button class="ib" id="undo" ${S.hist.length?'':'disabled'}>Geri al</button><button class="ib" id="menu">Menü</button></div></div>
    <div class="teams ${S.teams.length>2?'many':''}">${S.teams.map((tm,i)=>`<section class="tc ${i===S.ti?'act':''} ${tm.rem<=180?'out':''}" style="--c:${COL[tm.c]}">
      <h2><span class="dot"></span>${esc(tm.name)}</h2><div class="rem num">${tm.rem}</div>
      ${tm.players.map((pl,j)=>`<div class="pl ${i===S.ti&&j===tm.pi?'on':''}"><span>${esc(pl.name)}</span><b>${pl.total}</b></div>`).join('')}</section>`).join('')}</div>
    <div class="turn" style="--c:${COL[t.c]}"><div><div class="who">${esc(p.name)}</div><div class="sub">${esc(t.name)} atıyor</div></div><div class="logs">${last}</div></div>
    <div class="entry" id="entry"><span class="val num" id="val"></span><span class="pre" id="pre"></span></div>
    <div class="quick"><button class="qk" data-q="0">Iska · 0</button>${t.rem<=180?`<button class="qk fin" data-q="${t.rem}">Tam ${t.rem} ile bitir</button>`:''}</div>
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
    else if(v>t.rem){el.classList.add('bust');pre.innerHTML=`Kalan ${t.rem}<span class="big">Bust olur</span>`}
    else if(v===t.rem){el.classList.add('fin');pre.innerHTML=`Tam sıfır<span class="big">Bitiriyor!</span>`}
    else pre.innerHTML=`Kalacak<span class="big">${t.rem-v}</span>`;
  }

  function shake(){const e=$('#entry');e.classList.remove('err');void e.offsetWidth;e.classList.add('err');buzz(60)}

  function submit(v){
    if(!S||S.screen!=='game'||!Number.isInteger(v))return;
    const r=engineSubmit(S,v);
    if(r==='invalid'){shake();return}
    if(r==='bust'){
      const e=S.log[S.log.length-1],t=S.teams[e.t],p=t.players[e.p],nx=S.teams[S.ti];
      flash('BUST',`${p.name} ${v} attı, ${t.rem} lazımdı. Sıra ${nx.name} takımında.`);buzz([90,60,90]);
    }
    entry='';save();render();
    if(r==='win')buzz([60,40,60,40,200]);
  }

  function undo(){
    const prev=engineUndo(S);
    if(!prev)return;
    S=prev;entry='';save();render();
  }

  function renderEnd(){
    const w=S.teams[S.winner],last=S.log[S.log.length-1],wp=w.players[last.p];
    const all=S.teams.flatMap(t=>t.players.map(p=>({...p,team:t.name})));
    const mvp=all.reduce((a,b)=>b.total>a.total?b:a,all[0]);
    app.innerHTML=`<div class="scroll end">
    <section class="win" style="--c:${COL[w.c]};--tx:${TX[w.c]}"><div class="wl">Kazanan</div><div class="wn num">${esc(w.name)}</div>
    <p>${esc(wp.name)} son turda tam ${last.v} atıp sıfırladı. Oyun ${S.round}. turda bitti.</p></section>
    <p class="mvp">En çok katkı: <b>${esc(mvp.name)}</b> (${esc(mvp.team)}), ${mvp.total} puan.</p>
    ${S.teams.map(tm=>`<section class="st" style="--c:${COL[tm.c]}"><h3><span class="dot"></span>${esc(tm.name)}<span class="r">${tm.rem?`${tm.rem} kaldı`:'bitirdi'}</span></h3>
      <div class="sr hd"><span>Oyuncu</span><span>Katkı</span><span>Ort.</span><span>En iyi</span><span>Bust</span></div>
      ${tm.players.map(pl=>`<div class="sr"><span class="nm">${esc(pl.name)}<i class="bar"><i style="width:${Math.min(100,Math.round(pl.total/S.start*100))}%"></i></i></span><b>${pl.total}</b><span>${pl.turns?Math.round(pl.total/pl.turns):0}</span><span>${pl.best}</span><span>${pl.busts}</span></div>`).join('')}
    </section>`).join('')}
    <div class="acts"><button class="go" id="rematch">Rövanş</button><button class="ib" id="newg">Takımları değiştir</button><button class="ib" id="undo">Son turu geri al</button></div>
    </div>`;
  }

  function render(){ctx.setChromeHidden(!!S&&S.screen==='game');if(!S||S.screen==='setup')renderSetup();else if(S.screen==='game')renderGame();else renderEnd()}

  function press(k){
    if(k==='del'){entry=entry.slice(0,-1);updEntry();return}
    if(k==='ok'){if(entry==='')return;submit(+entry);return}
    if(entry.length>=3)return;
    entry=entry==='0'?k:entry+k;updEntry();
  }

  app.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;const d=b.dataset;
    if(d.start){cfg.start=+d.start;saveCfg();renderSetup();return}
    if(d.rmt){cfg.teams.splice(+d.rmt,1);saveCfg();renderSetup();return}
    if(d.rmp){const[i,j]=d.rmp.split('-').map(Number);cfg.teams[i].players.splice(j,1);saveCfg();renderSetup();return}
    if(d.addp){const t=cfg.teams[+d.addp];t.players.push('');saveCfg();renderSetup();const n=$(`#p${d.addp}-${t.players.length-1}`);n&&n.focus();return}
    if(b.id==='addt'){cfg.teams.push({name:`Takım ${cfg.teams.length+1}`,players:['','']});saveCfg();renderSetup();return}
    if(b.id==='go'){startGame(0);return}
    if(d.k){press(d.k);wake();return}
    if(d.q!==undefined){entry='';submit(+d.q);return}
    if(b.id==='undo'){undo();return}
    if(b.id==='menu'){modal('Oyun menüsü','Skorlar kayıtlı, sayfayı kapatsan da kaldığın yerden devam edersin.',[
      {label:'Aynı takımlarla baştan başlat',fn:()=>startGame(S.starter)},
      {label:'Oyunu bitir, takımları değiştir',cls:'red',fn:()=>{S=null;save();render()}},
      {label:'Vazgeç'}]);return}
    if(b.id==='rematch'){startGame((S.starter+1)%S.teams.length);return}
    if(b.id==='newg'){S=null;save();render();return}
  });

  app.addEventListener('input',e=>{
    const el=e.target,d=el.dataset;
    if(el.id==='custom'){
      const v=parseInt(el.value.replace(/\D/g,''),10);
      if(v>=2&&v<=9999){cfg.start=v;saveCfg()}
      document.querySelectorAll('[data-start]').forEach(c=>c.classList.toggle('on',+c.dataset.start===cfg.start));
      el.classList.toggle('on',!PRESETS.includes(cfg.start));
      $('#go').textContent=`${cfg.start}'den başlat`;return;
    }
    if(d.tn!==undefined)cfg.teams[+d.tn].name=el.value;
    else if(d.p){const[i,j]=d.p.split('-').map(Number);cfg.teams[i].players[j]=el.value}
    else return;
    saveCfg();$('#order').innerHTML=orderText();
  });

  app.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.target.dataset&&e.target.dataset.p){
      const ins=[...document.querySelectorAll('input.t')],i=ins.indexOf(e.target);
      if(ins[i+1])ins[i+1].focus();else e.target.blur();e.preventDefault();
    }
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

  function start(d){
    if(d&&d.screen&&Array.isArray(d.teams))S=d;
    else{const g=ls.get('dart.game');if(g&&g.screen&&Array.isArray(g.teams))S=g}
    if(S&&!Array.isArray(S.hist))S.hist=[];
    render();
  }
  start();
  return()=>{document.removeEventListener('keydown',onKey);document.removeEventListener('visibilitychange',onVis);if(wl){wl.release().catch(()=>{});wl=null}};
}
