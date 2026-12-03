import {createVerdictCard,verdictHonours} from './community.mjs';
import {esc} from './fanta/formato.mjs';
import {bindSwipeBack} from './match-page.mjs';
import {openSiteOverlay} from './site-overlay.mjs';

const formatPoints=new Intl.NumberFormat('it-IT',{maximumFractionDigits:2}).format;
const chevron='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg>';

function verdictSheet(trigger,{type,title,closeLabel,content,back=false}){
 const dialog=trigger.ownerDocument.createElement('dialog');
 dialog.className='verdict-bottom-sheet verdict-'+type+'-sheet';
 dialog.setAttribute('aria-labelledby','verdict-sheet-title');
 dialog.innerHTML=`<div class="v2-sheet-handle" data-sheet-grip aria-hidden="true"></div>
  <header class="verdict-sheet-heading">
   ${back?`<button type="button" class="verdict-sheet-back" data-honour-back aria-label="Torna all’albo" hidden>${chevron}</button>`:''}
   <h2 id="verdict-sheet-title">${title}</h2>
   <button type="button" class="secondary verdict-sheet-close" aria-label="${closeLabel}" autofocus>×</button>
  </header>${content}`;
 const close=openSiteOverlay(dialog,trigger);
 dialog.querySelector('.verdict-sheet-close').onclick=close;
 return dialog;
}

export function openVerdictPostcard(trigger,league,source,competitionKey,roundId){
 const category=trigger.dataset.verdictCard;
 const markup=uid=>createVerdictCard(league,source,competitionKey,uid,roundId,{category});
 const dialog=verdictSheet(trigger,{type:'postcard',title:'Cartolina del Bar',closeLabel:'Chiudi la cartolina',
  content:`<div class="verdict-postcard-slot"><div class="verdict-postcard-fit">${markup()}</div></div>`});
 const slot=dialog.querySelector('.verdict-postcard-slot'),card=slot.firstElementChild,win=dialog.ownerDocument.defaultView;
 const fit=()=>{
  slot.style.removeProperty('height');
  card.style.removeProperty('transform');
  const height=card.offsetHeight, available=slot.clientHeight;
  if(height>available&&available>0){
   slot.style.height=available+'px';
   card.style.transform='scale('+available/height+')';
  }
 };
 const resize=new win.ResizeObserver(fit);
 resize.observe(card);
 win.addEventListener('resize',fit);
 dialog.addEventListener('close',()=>{
  resize.disconnect();
  win.removeEventListener('resize',fit);
 },{once:true});
 dialog.addEventListener('click',event=>{
  const winner=event.target.closest('[data-verdict-player]');
  if(!winner||winner.ariaPressed==='true')return;
  card.innerHTML=markup(winner.dataset.verdictPlayer);
  fit();
  card.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 });
 fit();
}

function honourCount(entry,kind){
 const n=entry[kind].length, singular=n===1, almost=kind==='almost';
 const label=`${n} ${singular?'volta':'volte'} ${almost?'quasi':'peggiore'}`;
 return n?`<button type="button" class="honour-${kind}" data-honour-kind="${kind}" data-honour-player="${esc(entry.uid)}">
  <b aria-hidden="true">${almost?'↑':'↓'}</b> ${label} <span aria-hidden="true">›</span></button>`:`<span class="honour-zero">${label}</span>`;
}

export function verdictHonoursList(entries){
 return `<div class="verdict-honours-list">${entries.map(entry=>`<article class="verdict-honour">
  <strong>${esc(entry.name)}</strong>
  <small>${entry.total?Math.round(entry.correct/entry.total*100):0}% esiti corretti · ${entry.days} ${entry.days===1?'giornata':'giornate'}</small>
  ${entry.perfect?`<small>✦ ${entry.perfect} ${entry.perfect===1?'schedina perfetta':'schedine perfette'}</small>`:''}
  <div class="verdict-honour-counts">${honourCount(entry,'almost')}${honourCount(entry,'worst')}</div>
 </article>`).join('')}</div>`;
}

export function verdictHonourHistory(entry,kind){
 return `<p class="verdict-honour-name">${esc(entry.name)}</p>
 <table class="verdict-honour-history"><thead><tr><th scope="col">Giornata</th><th scope="col">Azzeccate</th><th scope="col">Punti</th></tr></thead>
 <tbody>${entry[kind].map(row=>`<tr><th scope="row">${esc(row.title)}</th><td>${row.correct}/${row.total}</td><td>${formatPoints(row.points)}</td></tr>`).join('')}</tbody></table>`;
}

function slideHonours(stage,outgoing,incoming,direction){
 const top=outgoing.scrollTop,win=stage.ownerDocument.defaultView;
 stage.replaceChildren(incoming);
 if(!incoming.animate||win.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 outgoing.classList.add('is-leaving');
 outgoing.inert=true;
 stage.append(outgoing);
 outgoing.scrollTop=top;
 const timing={duration:190,easing:'ease-out'},translate=n=>({transform:'translateX('+n+'%)'});
 incoming.animate([translate(direction*100),translate(0)],timing);
 outgoing.animate([translate(0),translate(-direction*100)],timing).finished.then(()=>outgoing.remove(),()=>outgoing.remove());
}

export function openVerdictHonours(trigger,league,source,competitionKey){
 const entries=verdictHonours(league,source,competitionKey);
 const dialog=verdictSheet(trigger,{type:'honours',title:'Albo del Bar',closeLabel:'Chiudi l’albo',back:true,
  content:`<div class="verdict-honours-stage"><div class="verdict-honours-pane" data-overlay-scroll>${verdictHonoursList(entries)}</div></div>`});
 const stage=dialog.querySelector('.verdict-honours-stage'),back=dialog.querySelector('[data-honour-back]'),title=dialog.querySelector('h2');
 let current=stage.firstElementChild,origin=null,scroll=0;
 const show=(markup,direction)=>{
  const next=dialog.ownerDocument.createElement('div');
  next.className='verdict-honours-pane';
  next.setAttribute('data-overlay-scroll','');
  next.innerHTML=markup;
  slideHonours(stage,current,next,direction);
  current=next;
 };
 const returnToList=()=>{
  if(!origin)return;
  show(verdictHonoursList(entries),-1);
  current.scrollTop=scroll;
  const focus=[...current.querySelectorAll('[data-honour-kind]')].find(button=>
   button.dataset.honourKind===origin.honourKind&&button.dataset.honourPlayer===origin.honourPlayer);
  origin=null;
  title.textContent='Albo del Bar';
  back.hidden=true;
  focus?.focus({preventScroll:true});
 };
 back.onclick=returnToList;
 bindSwipeBack(stage,returnToList,'right');
 dialog.addEventListener('click',event=>{
  const button=event.target.closest('[data-honour-kind]');
  if(!button||origin)return;
  const {honourKind,honourPlayer}=button.dataset,entry=entries.find(p=>p.uid===honourPlayer);
  if(!entry?.[honourKind]?.length)return;
  origin={honourKind,honourPlayer};
  scroll=current.scrollTop;
  stage.style.height=stage.clientHeight+'px';
  title.textContent=honourKind==='almost'?'Mancava solo quella':'Peggiore di giornata';
  back.hidden=false;
  show(verdictHonourHistory(entry,honourKind),1);
  back.focus({preventScroll:true});
 });
}
