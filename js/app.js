import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth,signInAnonymously,createUserWithEmailAndPassword,signInWithEmailAndPassword,signOut,updateProfile,sendPasswordResetEmail} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getDatabase,ref,get,set,update,onValue,onDisconnect,goOnline} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import config from './config.js';
import {score} from './scoring.js';
import {REGLES,COOKIES,CONF,MENTIONS,CGU,CREDITS} from './regles.js';

const $=s=>document.querySelector(s), app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const CATS=['Prénom','Ville','Pays','Animal','Métier','Objet','Fruit ou légume','Marque','Personnalité','Film ou série'];
const AV=['🦊','🐼','🐙','🦁','🐸','🦉','🐳','🐝'];
const seen=new Set();
let auth,chatOff,db,uid,code,meta,players={},answers={},votes={},rulings={},offset=0,roundSubs=[],built='',phase='',stopSeen=0;
const R=p=>ref(db,`rooms/${code}/${p}`), room=()=>ref(db,'rooms/'+code);
const now=()=>Date.now()+offset, isHost=()=>meta?.host===uid;
const store=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);if(k!=='ck'&&localStorage.getItem('ck')==='ess')return;localStorage.setItem(k,v)}catch{return null}};
const toast=m=>{const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=m;document.body.append(t);setTimeout(()=>t.remove(),3000)};
const AUTHERR={'auth/invalid-credential':'E-mail ou mot de passe incorrect. Pas encore de compte ? Cliquez sur « Créer un compte ».','auth/invalid-email':'Adresse e-mail invalide.','auth/email-already-in-use':'Cet e-mail a déjà un compte : cliquez sur « Connexion ».','auth/weak-password':'Mot de passe trop court (6 caractères minimum).','auth/missing-password':'Entrez un mot de passe.','auth/too-many-requests':'Trop d’essais, réessayez dans quelques minutes.','auth/operation-not-allowed':'Connexion par e-mail non activée dans Firebase (Authentication).','auth/network-request-failed':'Pas de connexion internet.'};
const fail=e=>toast('Action impossible : '+e.message);
let actx,sound=true,lastTick=0;
const beep=(f=660,d=.12)=>{if(!sound)return;try{actx??=new AudioContext();actx.resume();const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=f;g.gain.value=.08;o.connect(g).connect(actx.destination);o.start();o.stop(actx.currentTime+d)}catch{}};
const leave=async force=>{if(!force&&meta&&meta.state!=='end'&&!confirm('Quitter la partie en cours ?'))return;window.onbeforeunload=null;try{if(code)await set(R(`players/${uid}/online`),false)}catch{}location.href=location.pathname};
const list=()=>Object.entries(players).sort((a,b)=>(b[1].score||0)-(a[1].score||0));

let P={theme:store('theme')||(store('bg')&&store('bg')!=='#020418'?'custom':'dark'),bg:store('bg')||'#020418',card:store('card')||'',accent:store('accent')||'#0a84ff',anim:store('anim')!=='0'},dip;
const lum=h=>{const n=parseInt(h.slice(1),16);return((n>>16)*299+((n>>8)&255)*587+(n&255)*114)/1000};
const apply=()=>{const st=document.documentElement.style,dark=P.theme==='dark'||(P.theme==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches),
  cu=P.theme==='custom',bgc=cu?P.bg:dark?'#020418':'#f2f2f7',cc=cu?P.card:'',lb=lum(bgc)>140,lc=cc?lum(cc)>140:lb;
  st.setProperty('--bg',bgc);st.setProperty('--tx',lb?'#111':'#f5f5f7');st.setProperty('--ctx',lc?'#111':'#f5f5f7');st.setProperty('--card',cc?cc+'e6':lb?'#ffffffcc':'#ffffff14');
  st.setProperty('--in',lc?'#00000014':'#ffffff1f');st.setProperty('--a',P.accent);st.colorScheme=lb?'light':'dark';
  document.body.classList.toggle('noanim',!P.anim);document.querySelector('meta[name=theme-color]').content=bgc};
const setPref=(k,v)=>{P[k]=v;store(k,k==='anim'?(v?'1':'0'):v);apply();if(auth?.currentUser&&!auth.currentUser.isAnonymous&&store('ck')!=='ess')set(ref(db,`users/${uid}/prefs`),P).catch(()=>{})};
const loadPrefs=async()=>{if(auth.currentUser.isAnonymous)return;try{const x=await get(ref(db,`users/${uid}/prefs`));if(x.exists()){Object.assign(P,x.val());apply()}}catch{}};
apply();matchMedia('(prefers-color-scheme: dark)').addEventListener('change',apply);
const custom=(k,v)=>{P.theme='custom';store('theme','custom');setPref(k,v)};
addEventListener('beforeinstallprompt',e=>{e.preventDefault();dip=e;document.querySelectorAll('.inst').forEach(b=>b.hidden=false)});
const standalone=matchMedia('(display-mode: standalone)').matches, ios=/iphone|ipad/i.test(navigator.userAgent);
const install=async()=>{if(dip){dip.prompt();dip=null}else toast(ios?'Safari : Partager, puis « Sur l’écran d’accueil ».':'Menu du navigateur : « Installer l’application ».')};
const fullscreen=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.().catch(()=>toast('Plein écran indisponible ici'));
const dlg=()=>$('#dlg');
function doc(title,html,back){const d=dlg();d.innerHTML=`<h2>${title}</h2>${html}<div class="row"><button class="p" id="dback">${back?'Retour':'Fermer'}</button></div>`;$('#dback').onclick=()=>back?back():d.close();if(!d.open)d.showModal()}
function settings(){
  doc('Réglages',`<p class="mut">Thème</p><div class="row seg" id="ptheme">${[['auto','🌗 Auto'],['light','☀️ Clair'],['dark','🌙 Sombre']].map(([t,l])=>`<button data-t="${t}" class="${P.theme===t?'p':''}">${l}</button>`).join('')}</div>
  <label class="line">Fond<input type="color" id="pbg" value="${P.bg}"></label>
  <label class="line">Cartes<input type="color" id="pcard" value="${P.card||'#1c1c2e'}"></label>
  <label class="line">Accent<input type="color" id="pacc" value="${P.accent}"></label>
  <label class="line">Animations<input type="checkbox" id="panim" ${P.anim?'checked':''}></label>
  <label class="line">Cookies<select id="pck"><option value="all">Préférences enregistrées</option><option value="ess">Essentiels seulement</option></select></label>
  <div class="row"><button id="psnd">${sound?'🔊 Son activé':'🔇 Son coupé'}</button><button id="preset">Couleurs par défaut</button><button id="pfs">Plein écran</button><button class="inst" id="pinst" ${dip||standalone?'':'hidden'}>Installer</button><button id="pdel">Effacer mes données locales</button></div>
  <p class="mut">${auth.currentUser.isAnonymous?'Créez un compte pour retrouver votre thème et vos couleurs sur tous vos appareils.':'Votre thème et vos couleurs sont enregistrés sur votre compte.'}</p>
  <div class="row"><button id="pc">Confidentialité</button><button id="pm">Mentions légales</button><button id="pg">Conditions</button></div><p class="mut">${CREDITS}</p>`);
  $('#pck').value=store('ck')==='ess'?'ess':'all';
  document.querySelectorAll('#ptheme [data-t]').forEach(b=>b.onclick=()=>{setPref('theme',b.dataset.t);settings()});
  $('#pbg').oninput=e=>custom('bg',e.target.value);$('#pcard').oninput=e=>custom('card',e.target.value);$('#pacc').oninput=e=>setPref('accent',e.target.value);
  $('#panim').onchange=e=>setPref('anim',e.target.checked);
  $('#pck').onchange=e=>{localStorage.setItem('ck',e.target.value);if(e.target.value==='ess')['theme','bg','card','accent','anim','name'].forEach(k=>localStorage.removeItem(k))};
  $('#psnd').onclick=e=>{sound=!sound;e.target.textContent=sound?'🔊 Son activé':'🔇 Son coupé'};
  $('#preset').onclick=()=>{setPref('card','');setPref('accent','#0a84ff');setPref('bg','#020418');setPref('theme','dark');settings()};
  $('#pfs').onclick=fullscreen;$('#pinst').onclick=install;
  $('#pdel').onclick=()=>{if(confirm('Effacer les préférences de cet appareil ?')){localStorage.clear();location.reload()}};
  $('#pc').onclick=()=>doc('Confidentialité',CONF+COOKIES,settings);$('#pm').onclick=()=>doc('Mentions légales',MENTIONS,settings);$('#pg').onclick=()=>doc('Conditions d’utilisation',CGU,settings);
}
function home(){
  const u=auth.currentUser, guest=u.isAnonymous;
  app.innerHTML=`<div class="card hero"><img src="icons/192.png" alt="Logo" width="96" height="96"><h1>Petit Bac</h1>
  <input id="name" type="text" maxlength="16" placeholder="Pseudonyme" value="${esc(store('name')||u.displayName)}">
  <div class="row"><select id="av">${AV.map(a=>`<option>${a}</option>`).join('')}</select></div>
  <div class="row"><input id="code" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="Code de salle (6 chiffres)" value="${esc(location.hash.slice(1))}"></div>
  <div class="row"><button class="p" id="join">Rejoindre une salle</button><button class="p" id="create">Créer une salle</button></div></div>
  <div class="card"><h2>Mon compte</h2>${guest?`<input id="mail" type="email" placeholder="E-mail" autocomplete="email"><div class="row"><input id="pw" type="password" placeholder="Mot de passe (6 caractères min.)"></div>
  <div class="row"><button id="login">Connexion</button><button id="signup">Créer un compte</button></div><div class="row"><button id="forgot">Mot de passe oublié</button></div>`:`<p>Connecté : ${esc(u.email)}</p><button id="logout">Se déconnecter</button>`}</div>
  <details class="card" open><summary>Comment ça marche</summary>${REGLES}</details>
  <details class="card"><summary>Cookies et données</summary>${COOKIES}</details>
  <div class="row"><button class="inst p" id="inst" ${dip&&!standalone?'':'hidden'}>📲 Installer l’application</button><button id="home-set">⚙️ Réglages</button></div>
  <p class="foot mut">${CREDITS}</p><p class="foot"><button id="cg">Conditions</button> <button id="cf">Confidentialité</button> <button id="cm">Mentions</button> <button id="adm">Administration</button></p>`;
  $('#inst').onclick=install;$('#home-set').onclick=settings;$('#cg').onclick=()=>doc('Conditions d’utilisation',CGU);$('#cf').onclick=()=>doc('Confidentialité',CONF+COOKIES);$('#cm').onclick=()=>doc('Mentions légales',MENTIONS);
  $('#create').onclick=()=>enter(true).catch(fail);
  $('#join').onclick=()=>enter(false).catch(fail);
  $('#adm').onclick=()=>admin();
  const account=async fn=>{try{await fn(auth,$('#mail').value.trim(),$('#pw').value);const n=$('#name').value.trim();if(n)await updateProfile(auth.currentUser,{displayName:n});uid=auth.currentUser.uid;if(fn===createUserWithEmailAndPassword)setPref('theme',P.theme);else await loadPrefs();home()}catch(e){toast(AUTHERR[e.code]||'Compte : '+e.code)}};
  if(guest){$('#forgot').onclick=()=>sendPasswordResetEmail(auth,$('#mail').value.trim()).then(()=>toast('E-mail de réinitialisation envoyé'),e=>toast(AUTHERR[e.code]||'Compte : '+e.code));$('#login').onclick=()=>account(signInWithEmailAndPassword);$('#signup').onclick=()=>account(createUserWithEmailAndPassword)}
  else $('#logout').onclick=async()=>{await signOut(auth);uid=(await signInAnonymously(auth)).user.uid;home()};
}
async function admin(){
  let ok=false;try{ok=(await get(ref(db,'admins/'+uid))).val()===true}catch{}
  if(!ok){app.innerHTML=`<div class="card"><h2>Accès réservé</h2><p>Connectez-vous avec le compte administrateur. Identifiant de ce compte :</p><code>${esc(uid)}</code><p><button id="back">Retour</button></p></div>`;$('#back').onclick=home;return}
  const all=(await get(ref(db,'rooms'))).val()||{};
  app.innerHTML=`<div class="card"><h2>Salles (${Object.keys(all).length})</h2>${Object.entries(all).map(([c,v])=>`<div class="line"><span>${esc(c)} · ${Object.keys(v.players||{}).length} joueur(s) · ${esc(v.meta?.state)}</span><button data-del="${esc(c)}">Supprimer</button></div>`).join('')}<button id="back">Retour</button></div>`;
  $('#back').onclick=home;
  app.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>set(ref(db,'rooms/'+b.dataset.del),null).then(admin).catch(fail));
}
async function enter(create){
  const name=$('#name').value.trim(), avatar=$('#av').value;
  if(!name) throw Error('choisissez un pseudonyme.');
  store('name',name);
  if(create){
    do{code=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000)}while((await get(R('meta'))).exists());
    await set(R('meta'),{host:uid,state:'lobby',round:0,chat:true,created:now()});
  }else{
    code=$('#code').value.trim();
    if(!/^\d{6}$/.test(code)) throw Error('le code contient 6 chiffres.');
    const m=(await get(R('meta'))).val();
    if(!m) throw Error('salle introuvable.');
  }
  const old=(await get(R('players/'+uid))).val();
  await update(R('players/'+uid),{name,avatar,online:true,...(old?{}:{ready:false,progress:0})});
  location.hash=code;
  $('#chat').hidden=false;
  onValue(R('chat'),s=>{const l=$('#msgs');l.innerHTML=Object.values(s.val()||{}).slice(-50).map(m=>`<p><b>${esc(m.name)}</b> ${esc(m.text)}</p>`).join('');l.scrollTop=l.scrollHeight},()=>{});
  $('#send').onclick=()=>{const t=$('#msg').value.trim();if(!t)return;$('#msg').value='';set(R(`chat/${now()}_${uid.slice(0,6)}`),{uid,name,text:t}).catch(fail)};
  $('#msg').onkeydown=e=>{if(e.key==='Enter')$('#send').click()};
  const ferr=e=>toast('Synchro impossible : '+e.code+' (règles Firebase publiées ?)');
  onValue(R('players'),s=>{players=s.val()||{};render()},ferr);
  onValue(R('meta'),s=>{meta=s.val();if(!meta){toast('Salle supprimée.');return setTimeout(()=>leave(true),1200)}sync()},ferr);
  onValue(ref(db,'.info/connected'),s=>{$('#net').hidden=!!s.val();if(s.val()){onDisconnect(R(`players/${uid}/online`)).set(false);set(R(`players/${uid}/online`),true)}});
}
function sync(){
  if(!meta) return;
  const key=meta.state+meta.round;
  if(key!==phase){
    phase=key;stopSeen=0;built='';
    roundSubs.forEach(f=>f());roundSubs=[];answers={};votes={};rulings={};app.classList.remove('in');void app.offsetWidth;app.classList.add('in');
    if(meta.state==='review') roundSubs=[
      onValue(R('answers/'+meta.round),s=>{answers=s.val()||{};render()}),
      onValue(R('votes/'+meta.round),s=>{votes=s.val()||{};render()}),
      onValue(R('rulings/'+meta.round),s=>{rulings=s.val()||{};render()})];
  }
  if(meta.stoppedBy && !stopSeen) stopSeen=Date.now();
  render();
}
function render(){
  if(!meta) return;
  $('#chat').hidden=meta.chat===false;
  window.onbeforeunload=meta.state==='end'?null:e=>{e.preventDefault();e.returnValue=''};
  if(meta.state==='lobby') return lobby();
  if(meta.state==='play') return play();
  if(meta.state==='review') return review();
  const l=list();
  app.innerHTML=`<div class="card"><h1>🏆 ${esc(l[0]?.[1].name)} gagne</h1><p class="mut">Classement final</p>${l.map(([,p],i)=>`<div class="line pop big" style="animation-delay:${i*.18}s"><span>${['🥇','🥈','🥉'][i]||i+1} ${esc(p.avatar)} ${esc(p.name)}</span><b>${p.score||0}</b></div>`).join('')}
  ${isHost()?'<div class="row"><button class="p" id="again">Rejouer</button></div>':''}</div>`;
  if(isHost()) $('#again').onclick=()=>{
    const u={'meta/state':'lobby','meta/round':0,'meta/used':null,answers:null,votes:null,rulings:null};
    Object.keys(players).forEach(p=>u[`players/${p}/score`]=0);
    update(room(),u).catch(fail);
  };
}
function lobby(){
  if(!$('#lobby')){
    app.innerHTML=`<div id="lobby"><div class="card"><p class="mut">Code de la salle</p><div class="bigcode" id="bigcode" role="button" tabindex="0" aria-label="Copier le code">${code.slice(0,3)} ${code.slice(3)}</div><div id="who"></div>
    <div class="row"><button id="ready">Je suis prêt</button><button id="copy">Inviter des amis</button></div></div>
    <div class="card" id="opts"><h2>Réglages</h2>${CATS.map(c=>`<label class="line">${c}<input type="checkbox" value="${c}" checked></label>`).join('')}
    <input id="extra" type="text" maxlength="80" placeholder="Catégories en plus, séparées par des virgules">
    <label>Secondes par manche<select id="dur"><option>60</option><option selected>120</option><option>180</option></select></label>
    <label>Manches<select id="nb"><option>3</option><option selected>5</option><option>8</option></select></label>
    <input id="letters" type="text" maxlength="26" value="ABCDEFGHIJLMNOPRSTV" aria-label="Lettres possibles">
    <label class="line">Chat activé<input type="checkbox" id="chaton" checked></label>
    <div class="row"><button class="p" id="start">Lancer la partie</button></div></div></div>`;
    $('#bigcode').onclick=()=>navigator.clipboard?.writeText(code).then(()=>toast('Code copié'),()=>{});
    $('#ready').onclick=()=>set(R(`players/${uid}/ready`),!players[uid]?.ready).catch(fail);
    $('#copy').onclick=async()=>{try{if(navigator.share)await navigator.share({title:'Petit Bac',text:'Rejoins ma salle '+code,url:location.href});else{await navigator.clipboard.writeText(location.href);toast('Lien copié')}}catch(e){if(e.name!=='AbortError')toast('Code de la salle : '+code)}};
    $('#chaton').onchange=e=>set(R('meta/chat'),e.target.checked).catch(fail);
    $('#start').onclick=()=>{
      const cats=[...app.querySelectorAll('#opts input[value]:checked')].map(i=>i.value).concat($('#extra').value.split(',').map(x=>x.trim().slice(0,30)).filter(Boolean)).slice(0,14);
      if(!cats.length) return toast('Cochez au moins une catégorie.');
      nextRound({...meta,cats,duration:+$('#dur').value,rounds:+$('#nb').value,uniq:2,shared:1,letters:$('#letters').value.toUpperCase().replace(/[^A-Z]/g,'')||'ABCDEFGHIJLMNOPRSTV',round:0,used:''});
    };
  }
  const on=Object.values(players).filter(p=>p.online);
  $('#who').innerHTML=Object.entries(players).map(([id,p])=>`<div class="line${seen.has(id)?'':' pop'}"><span>${esc(p.avatar)} ${esc(p.name)}${id===meta.host?' (hôte)':''}</span><span>${!p.online?'Déconnecté':p.ready?'Prêt':'Pas prêt'}</span></div>`).join('');
  Object.keys(players).forEach(id=>seen.add(id));
  $('#opts').hidden=!isHost();
  $('#start').textContent=on.length<2?'Lancer seul (les autres rejoindront en cours)':'Lancer la partie';
}
function nextRound(cfg){
  let free=[...cfg.letters].filter(l=>!(cfg.used||'').includes(l));
  if(!free.length) free=[...cfg.letters];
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
    $('#stop').onclick=()=>{
      const empty=inputs.find(x=>!x.value.trim());
      if(empty){toast('Non ! Remplis toutes les cases.');beep(200,.3);empty.focus();return}
      set(R('meta/stoppedBy'),uid).catch(()=>{});
    };
  }
  $('#prog').innerHTML=Object.values(players).map(p=>`<div class="line"><span>${esc(p.avatar)} ${esc(p.name)}</span><span>${p.progress||0}/${meta.cats.length}</span></div>`).join('');
  if(meta.stoppedBy){app.querySelectorAll('[data-i]').forEach(i=>i.disabled=true);$('#stop').disabled=true;$('#stop').textContent=`STOP par ${players[meta.stoppedBy]?.name||'un joueur'}`}
}
function review(){
  const {res}=score({...meta,players,answers,rulings}), host=isHost();
  app.innerHTML=`<h2>Manche ${meta.round}, lettre ${meta.letter}</h2><p class="mut">Pas convaincu ? Appuyez sur « Signaler », débattez dans le chat, puis l’hôte tranche.</p><div class="grid">${meta.cats.map((c,i)=>`<div class="card"><h3>${esc(c)}</h3>${Object.entries(players).map(([id,p])=>{
    const k=id+'_'+i, rl=rulings[k], f=Object.keys(votes[k]||{}).length;
    return `<div class="ans"><div class="line"><span class="${res[k]?'':'no'}">${esc(p.name)} : ${esc(answers[id]?.['c'+i]||'—')} <b>(+${res[k]})</b></span>${id!==uid?`<button data-k="${k}">${votes[k]?.[uid]?'Retirer':'Signaler'}</button>`:''}</div>${f||rl?`<div class="line flag"><span>${f?'🚩 '+f+' · ':''}${rl==='no'?'Refusée par l’hôte':rl==='ok'?'Validée par l’hôte':'En débat'}</span>${host?`<span><button data-r="${k}" data-v="ok">Valider</button> <button data-r="${k}" data-v="no">Refuser</button></span>`:''}</div>`:''}</div>`}).join('')}</div>`).join('')}</div>
  <div class="card">${list().map(([,p])=>`<div class="line"><span>${esc(p.name)}</span><b>${p.score||0}</b></div>`).join('')}${host?'<button class="p" id="ok">Valider les scores</button>':'L’hôte valide les scores.'}</div>`;
  app.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>set(R(`votes/${meta.round}/${b.dataset.k}/${uid}`),votes[b.dataset.k]?.[uid]?null:true).catch(fail));
  app.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>set(R(`rulings/${meta.round}/${b.dataset.r}`),b.dataset.v).catch(fail));
  if(host) $('#ok').onclick=async e=>{
    e.target.disabled=true;
    const {gain}=score({...meta,players,answers,rulings}), u={};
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
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&code){goOnline(db);set(R(`players/${uid}/online`),true).catch(()=>{})}});
$('#gear').onclick=settings;
$('#fs').onclick=fullscreen;
if(!document.documentElement.requestFullscreen)$('#fs').hidden=true;

try{
  db=getDatabase(initializeApp(config));
  onValue(ref(db,'.info/connected'),s=>$('#net').textContent=s.val()?'En ligne':'Hors ligne');
  onValue(ref(db,'.info/serverTimeOffset'),s=>offset=s.val()||0);
  auth=getAuth();await auth.authStateReady();
  uid=(auth.currentUser||(await signInAnonymously(auth)).user).uid;
  await loadPrefs();
  home();
  if(!store('ck')){$('#ck').hidden=false;$('#ckok').onclick=()=>{store('ck','all');$('#ck').hidden=true};$('#ckess').onclick=()=>{['bg','card','accent','anim','name'].forEach(k=>localStorage.removeItem(k));store('ck','ess');$('#ck').hidden=true}}
}catch(e){app.textContent='Vérifiez js/config.js : '+e.message}

if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
