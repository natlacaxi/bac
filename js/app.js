import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth,signInAnonymously} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getDatabase,ref,get,set,update,onValue,onDisconnect} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import config from './config.js';
import {score} from './scoring.js';

const $=s=>document.querySelector(s), app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const CATS=['Prénom','Ville','Pays','Animal','Métier','Objet','Fruit ou légume','Marque','Personnalité','Film ou série'];
const AV=['🦊','🐼','🐙','🦁','🐸','🦉','🐳','🐝'];
let db,uid,code,meta,players={},answers={},votes={},offset=0,roundSubs=[],built='',phase='',stopSeen=0;
const R=p=>ref(db,`rooms/${code}/${p}`), room=()=>ref(db,'rooms/'+code);
const now=()=>Date.now()+offset, isHost=()=>meta?.host===uid;
const store=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch{return null}};
const toast=m=>{const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=m;document.body.append(t);setTimeout(()=>t.remove(),3000)};
const fail=e=>toast('Action impossible : '+e.message);
let actx,sound=true,lastTick=0;
const beep=(f=660,d=.12)=>{if(!sound)return;try{actx??=new AudioContext();actx.resume();const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=f;g.gain.value=.08;o.connect(g).connect(actx.destination);o.start();o.stop(actx.currentTime+d)}catch{}};
const leave=async()=>{try{if(code)await set(R(`players/${uid}/online`),false)}catch{}location.href=location.pathname};
const list=()=>Object.entries(players).sort((a,b)=>(b[1].score||0)-(a[1].score||0));

const setAccent=v=>{document.documentElement.style.setProperty('--a',v);store('accent',v)};
$('#accent').value=store('accent')||'#0a84ff';setAccent($('#accent').value);
$('#accent').oninput=e=>setAccent(e.target.value);

function home(){
  app.innerHTML=`<div class="card"><h1>Une lettre, dix idées.</h1>
  <input id="name" type="text" maxlength="16" placeholder="Pseudonyme" value="${esc(store('name'))}">
  <div class="row"><select id="av">${AV.map(a=>`<option>${a}</option>`).join('')}</select></div>
  <div class="row"><button class="p" id="create">Créer une partie</button></div>
  <div class="row"><input id="code" type="text" maxlength="6" placeholder="Code de salle" value="${esc(location.hash.slice(1))}"><button id="join">Rejoindre</button></div></div>
  <details class="card"><summary>Comment jouer ?</summary><p>À 2 joueurs ou plus. Trouvez pour chaque catégorie un mot qui commence par la lettre tirée. Le premier qui appuie sur STOP arrête la manche. Une réponse unique rapporte plus qu’une réponse partagée. Contestez les réponses douteuses : la majorité des autres joueurs l’emporte.</p></details>`;
  $('#create').onclick=()=>enter(true).catch(fail);
  $('#join').onclick=()=>enter(false).catch(fail);
}
async function enter(create){
  const name=$('#name').value.trim(), avatar=$('#av').value;
  if(!name) throw Error('choisissez un pseudonyme.');
  store('name',name);
  if(create){
    const abc='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    do{code=Array.from(crypto.getRandomValues(new Uint32Array(6)),n=>abc[n%abc.length]).join('')}while((await get(R('meta'))).exists());
    await set(R('meta'),{host:uid,state:'lobby',round:0,created:now()});
  }else{
    code=$('#code').value.trim().toUpperCase();
    if(!/^[A-Z0-9]{6}$/.test(code)) throw Error('le code contient 6 caractères.');
    const m=(await get(R('meta'))).val();
    if(!m) throw Error('salle introuvable.');
    if(m.state!=='lobby' && !(await get(R('players/'+uid))).exists()) throw Error('la partie a déjà commencé.');
  }
  const old=(await get(R('players/'+uid))).val();
  await update(R('players/'+uid),{name,avatar,online:true,...(old?{}:{ready:false,progress:0})});
  location.hash=code;
  onValue(R('players'),s=>{players=s.val()||{};render()});
  onValue(R('meta'),s=>{meta=s.val();sync()});
  onValue(ref(db,'.info/connected'),s=>{if(s.val()){onDisconnect(R(`players/${uid}/online`)).set(false);set(R(`players/${uid}/online`),true)}});
}
function sync(){
  if(!meta) return;
  const key=meta.state+meta.round;
  if(key!==phase){
    phase=key;stopSeen=0;built='';
    roundSubs.forEach(f=>f());roundSubs=[];answers={};votes={};
    if(meta.state==='review') roundSubs=[
      onValue(R('answers/'+meta.round),s=>{answers=s.val()||{};render()}),
      onValue(R('votes/'+meta.round),s=>{votes=s.val()||{};render()})];
  }
  if(meta.stoppedBy && !stopSeen) stopSeen=Date.now();
  render();
}
function render(){
  if(!meta) return;
  if(meta.state==='lobby') return lobby();
  if(meta.state==='play') return play();
  if(meta.state==='review') return review();
  const l=list();
  app.innerHTML=`<div class="card"><h1>🏆 ${esc(l[0]?.[1].name)} gagne</h1>${l.map(([,p],i)=>`<div class="line"><span>${['🥇','🥈','🥉'][i]||i+1} ${esc(p.avatar)} ${esc(p.name)}</span><b>${p.score||0}</b></div>`).join('')}
  ${isHost()?'<div class="row"><button class="p" id="again">Rejouer</button></div>':''}</div>`;
  if(isHost()) $('#again').onclick=()=>{
    const u={'meta/state':'lobby','meta/round':0,'meta/used':null,answers:null,votes:null};
    Object.keys(players).forEach(p=>u[`players/${p}/score`]=0);
    update(room(),u).catch(fail);
  };
}
function lobby(){
  if(!$('#lobby')){
    app.innerHTML=`<div id="lobby"><div class="card"><h2>Salle ${esc(code)}</h2><div id="who"></div>
    <div class="row"><button id="ready">Je suis prêt</button><button id="copy">Inviter des amis</button></div></div>
    <div class="card" id="opts"><h2>Réglages</h2>${CATS.map(c=>`<label class="line">${c}<input type="checkbox" value="${c}" checked></label>`).join('')}
    <input id="extra" type="text" maxlength="80" placeholder="Catégories en plus, séparées par des virgules">
    <label>Secondes par manche<select id="dur"><option>60</option><option selected>120</option><option>180</option></select></label>
    <label>Manches<select id="nb"><option>3</option><option selected>5</option><option>8</option></select></label>
    <label>Points, réponse unique<select id="u"><option>20</option><option>15</option></select></label>
    <label>Points, réponse partagée<select id="s"><option>10</option><option>5</option></select></label>
    <div class="row"><button class="p" id="start">Lancer la partie</button></div></div></div>`;
    $('#ready').onclick=()=>set(R(`players/${uid}/ready`),!players[uid]?.ready).catch(fail);
    $('#copy').onclick=async()=>{try{if(navigator.share)await navigator.share({title:'Petit Bac',text:'Rejoins ma salle '+code,url:location.href});else{await navigator.clipboard.writeText(location.href);toast('Lien copié')}}catch(e){if(e.name!=='AbortError')toast('Code de la salle : '+code)}};
    $('#start').onclick=()=>{
      const cats=[...app.querySelectorAll('input:checked')].map(i=>i.value).concat($('#extra').value.split(',').map(x=>x.trim().slice(0,30)).filter(Boolean)).slice(0,14);
      if(!cats.length) return alert('Cochez au moins une catégorie.');
      nextRound({...meta,cats,duration:+$('#dur').value,rounds:+$('#nb').value,uniq:+$('#u').value,shared:+$('#s').value,round:0,used:''});
    };
  }
  const on=Object.values(players).filter(p=>p.online);
  $('#who').innerHTML=Object.entries(players).map(([id,p])=>`<div class="line"><span>${esc(p.avatar)} ${esc(p.name)}${id===meta.host?' (hôte)':''}</span><span>${!p.online?'Déconnecté':p.ready?'Prêt':'Pas prêt'}</span></div>`).join('');
  $('#opts').hidden=!isHost();
  $('#start').disabled=on.length<2||on.some(p=>!p.ready);
}
function nextRound(cfg){
  const free=[...'ABCDEFGHIJLMNOPRSTV'].filter(l=>!(cfg.used||'').includes(l));
  const letter=free[Math.floor(Math.random()*free.length)];
  update(room(),{meta:{...cfg,state:'play',round:cfg.round+1,letter,used:(cfg.used||'')+letter,endsAt:now()+cfg.duration*1000,stoppedBy:null}}).catch(fail);
}
function play(){
  if(built!=='play'){
    built='play';
    app.innerHTML=`<div class="letter">${meta.letter}</div><div id="left" class="left"></div><progress id="time" max="${meta.duration}"></progress><div class="card" id="prog"></div>
    <div class="card grid">${meta.cats.map((c,i)=>`<label>${esc(c)}<input type="text" maxlength="40" data-i="${i}" autocomplete="off"></label>`).join('')}</div><button class="stop" id="stop">STOP</button>`;
    set(R(`players/${uid}/progress`),0);
    const path=`answers/${meta.round}/${uid}`, inputs=[...app.querySelectorAll('[data-i]')];
    beep(880,.25);
    inputs.forEach((inp,n)=>{
      inp.enterKeyHint=n<inputs.length-1?'next':'done';
      inp.onkeydown=e=>{if(e.key==='Enter')inputs[n+1]?inputs[n+1].focus():inp.blur()};
      get(R(`${path}/c${inp.dataset.i}`)).then(s=>inp.value=s.val()||'').catch(()=>{});
      inp.oninput=()=>{
        set(R(`${path}/c${inp.dataset.i}`),inp.value).catch(()=>{});
        set(R(`players/${uid}/progress`),inputs.filter(x=>x.value.trim()).length);
      };
    });
    $('#stop').onclick=()=>set(R('meta/stoppedBy'),uid).catch(()=>{});
  }
  $('#prog').innerHTML=Object.values(players).map(p=>`<div class="line"><span>${esc(p.avatar)} ${esc(p.name)}</span><span>${p.progress||0}/${meta.cats.length}</span></div>`).join('');
  if(meta.stoppedBy){app.querySelectorAll('[data-i]').forEach(i=>i.disabled=true);$('#stop').disabled=true;$('#stop').textContent=`STOP par ${players[meta.stoppedBy]?.name||'un joueur'}`}
}
function review(){
  const {res}=score({...meta,players,answers,votes});
  app.innerHTML=`<h2>Manche ${meta.round}, lettre ${meta.letter}</h2><div class="grid">${meta.cats.map((c,i)=>`<div class="card"><h3>${esc(c)}</h3>${Object.entries(players).map(([id,p])=>{
    const k=id+'_'+i;
    return `<div class="line"><span class="${res[k]?'':'no'}">${esc(p.name)} : ${esc(answers[id]?.['c'+i]||'—')} (${res[k]})</span>${id!==uid?`<button data-k="${k}">${votes[k]?.[uid]?'Annuler':'Contester'}</button>`:''}</div>`}).join('')}</div>`).join('')}</div>
  <div class="card">${list().map(([,p])=>`<div class="line"><span>${esc(p.name)}</span><b>${p.score||0}</b></div>`).join('')}${isHost()?'<button class="p" id="ok">Valider les scores</button>':'L’hôte valide les scores.'}</div>`;
  app.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>set(R(`votes/${meta.round}/${b.dataset.k}/${uid}`),votes[b.dataset.k]?.[uid]?null:true).catch(fail));
  if(isHost()) $('#ok').onclick=async e=>{
    e.target.disabled=true;
    const {gain}=score({...meta,players,answers,votes}), u={};
    Object.entries(players).forEach(([id,p])=>u[`players/${id}/score`]=(p.score||0)+gain[id]);
    const last=meta.round>=meta.rounds;
    if(last) u['meta/state']='end';
    try{await update(room(),u);if(!last) nextRound(meta)}catch(err){fail(err)}
  };
}
setInterval(()=>{
  if(!meta) return;
  if(meta.state==='play'){
    const left=Math.max(0,(meta.endsAt-now())/1000);
    if($('#time')) $('#time').value=left;
    const sec=Math.ceil(left), el=$('#left');
    if(el){el.textContent=sec+' s';el.classList.toggle('urgent',sec<=10)}
    if(sec>0 && sec<=10 && sec!==lastTick){lastTick=sec;beep();navigator.vibrate?.(40)}
    if(isHost() && (left===0 || stopSeen && Date.now()-stopSeen>1200)) set(R('meta/state'),'review').catch(()=>{});
  }
  const online=Object.keys(players).filter(id=>players[id].online).sort();
  if(players[meta.host] && !players[meta.host].online && online[0]===uid) set(R('meta/host'),uid).catch(()=>{});
},500);

$('#quit').onclick=leave;
$('#snd').onclick=e=>{sound=!sound;e.target.textContent=sound?'🔊':'🔇'};

try{
  db=getDatabase(initializeApp(config));
  onValue(ref(db,'.info/connected'),s=>$('#net').textContent=s.val()?'En ligne':'Hors ligne');
  onValue(ref(db,'.info/serverTimeOffset'),s=>offset=s.val()||0);
  uid=(await signInAnonymously(getAuth())).user.uid;
  home();
}catch(e){app.textContent='Vérifiez js/config.js : '+e.message}
