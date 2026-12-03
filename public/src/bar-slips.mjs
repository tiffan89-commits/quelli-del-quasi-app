import {predictionStatus} from '../prediction.mjs';
import {quasiScene} from './quasi-scene.mjs';
import {inlineResultView,slipNotice} from './slip-results.mjs';
import {orderSlipMatches} from '../match-layout.mjs';
import {PITCH_FLIP_ICON} from './lineup-pitch.mjs';
import {barBrainIcon,barDiceIcon} from './bar-pick-tools.mjs';
import {barPickOriginEnabled,pickOrigin} from '../bar-pick-origin.mjs';
import {stableHash} from './reward-catalog.mjs';
// "Le schedine del Bar": one table tile, one small tile per player (Quasi, name, mini-schedina, joke, profile button).
// The verdict texts load in a single request after the first paint; the tiles never wait for them.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CODES={inter:'INT',internazionale:'INT',juventus:'JUV',napoli:'NAP',roma:'ROM',asroma:'ROM',milan:'MIL',acmilan:'MIL',atalanta:'ATA',fiorentina:'FIO',bologna:'BOL',lazio:'LAZ',sslazio:'LAZ',udinese:'UDI',genoa:'GEN',parma:'PAR',torino:'TOR',como:'COM',lecce:'LEC',cagliari:'CAG',verona:'VER',hellasverona:'VER',sassuolo:'SAS',cremonese:'CRE',pisa:'PIS'};
export function teamCode(name){const key=String(name||'').toLowerCase().replace(/[^a-z]/g,'');return CODES[key]||String(name||'?').replace(/[^A-Za-zÀ-ú]/g,'').slice(0,3).toUpperCase()||'?';}
const PICKS={'Under 2.5':'U2,5','Over 2.5':'O2,5','No Goal':'NG',Goal:'GG'};
export const pickCode=p=>PICKS[p]||String(p??'—');
const ARCHETYPES={
 Conservativo:['Notaio del pari','Cintura e X','Il Pompiere','Custode del punto','La X in banca','Rischio in ferie'],
 Prudente:['Geometra del Bar','Quota col casco','Contabile del gol','Ragioniere dell’X','Il Doppio Fondo','Freno a mano'],
 Random:['Random con una teoria','Oracolo a gettoni','Teoria da bancone','Dado con licenza','Il VAR del caso','Caos con metodo'],
 Incallito:['Quota senza freni','Il Golpista','Patto col recupero','Mister Colpaccio','Il Re del brivido','Pressing alle quote'],
 'Amante del rischio':['Tutto sul novanta','Il Matto del VAR','Quota da infarto','Brivido al banco','Speranza in area','Il Re dei pali'],
 skipped:['Fifone da bancone','Penna in panchina','Il Poco Convinto','Turno part time','Risparmio d’esiti','Panchinaro del Bar']
};
export function bettorSubtitle(p){
 const pool=ARCHETYPES[p.archetype==='Fifone da bancone'?'skipped':p.style];if(!pool)return (p.archetype||'').slice(0,21);
 const key=String(p.uid||'')+':'+String(p.round||'');let seed=0;
 for(const character of key)seed=(Math.imul(seed,31)+character.codePointAt(0))>>>0;
 return pool[seed%pool.length];
}
const riskColor=risk=>Math.max(0,Math.min(100,Number(risk)||0));
const riskBadge=risk=>`<span class="bar-risk-badge" style="--risk-hue:${Math.round((100-riskColor(risk))*1.2)}">Rischio ${riskColor(risk)}/100</span>`;
const chanceQuips=[
 'Ha delegato al fato. Il fato ha chiesto di essere pagato in gettoni.',
 'Il dado ha fatto la formazione. Se va male, conferenza stampa al dado.',
 'Ha studiato tutte le partite. Poi ha estratto il dado e ha chiuso il quaderno.',
 'Ha lasciato decidere al caso. Al Bar si chiama fiducia nello staff.',
 'Il fato ha preso la penna. Lui ha tenuto lo scontrino.',
 'Il dado ha parlato. Il debutto in panchina, invece, è rimandato.'
];
function slipOriginLabel(mode){
 if(!mode)return '';
 const label=mode==='random'?'Esiti sorteggiati':'Esiti scelti a mano';
 return `<span class="bar-pick-origin" role="img" aria-label="${label}" title="${label}">${mode==='random'?barDiceIcon:barBrainIcon}</span>`;
}
export function barBetTiles(r,slip,fmt,{interactive=true}={}){
 const tag=interactive?'button':'div';
 return orderSlipMatches(r.matches.filter(m=>!m.void)).map(m=>{
  const p=slip.picks?.[m.id],voided=slip.voidPicks?.includes(m.id),f=predictionStatus(m,p,!voided),odd=slip.acceptedOdds?.[m.id]??m.odds?.[p];
  const state=f?(f.winning?'win':'lose'):'';
  return `<${tag} ${interactive?'type="button"':''} class="bar-bet ${state}" ${interactive?`data-detail="${esc(m.id)}"`:''} data-result-row="${esc(m.id)}" data-saved-pick="${esc(voided?'':p||'')}" data-result-score="${esc(JSON.stringify(m.status==='LIVE'?m.liveScore||null:m.score||null))}" aria-label="${esc(m.home)} – ${esc(m.away)}: ${esc(p||'nessuna scelta')}${odd?' a quota '+fmt(odd):''}${voided?' · Annullata':f?' · '+(f.winning?'Indovinata':'Sbagliata'):''}"><span class="bar-teams">${esc(teamCode(m.home))}<i>–</i>${esc(teamCode(m.away))}</span><strong data-result-pick class="${state}"><b>${esc(pickCode(p))}</b></strong><span class="bar-score" data-inline-result>${voided?'Annullata':inlineResultView(m)}</span></${tag}>`;
 }).join('');
}
export function correctCount(r,slip){return r.matches.filter(m=>!m.void&&!slip.voidPicks?.includes(m.id)&&predictionStatus(m,slip.picks?.[m.id],true)?.winning).length;}
export function barSlipStub(r,slip,fmt,name,{compact=false}={}){
 const total=r.matches.filter(m=>!m.void).length,right=correctCount(r,slip);
 const played=r.eventBetting?r.matches.filter(m=>!m.void&&!slip.voidPicks?.includes(m.id)&&slip.picks?.[m.id]).length:total;
 const settled=r.matches.filter(m=>!m.void&&m.status==='FT').length;
 const hasResults=settled||r.matches.some(m=>m.status==='LIVE'&&Array.isArray(m.liveScore));
 return `<div class="bar-stub" aria-label="Schedina di ${esc(name)}"><div class="bar-stub-head"><span>${slip.stake} cr${slip.odds?' · quota '+fmt(slip.odds):''}</span><span class="bar-stub-status">${hasResults?`<b>${right}</b>/${played} azzeccate`:'In attesa dei risultati'}</span><span>${slip.pointsSettled?'<b>'+fmt(slip.points)+'</b> pt':''}${slip.creditsSettled?' · ritorno <b>'+fmt(slip.prize)+'</b>':''}</span></div><div class="bar-bets"${compact?` style="--fanta-slip-matches:${Math.max(1,total)}"`:''} data-slip-match-list>${barBetTiles(r,slip,fmt)}</div></div>`;
}
export function barSlipCard({l,r,slip,me,fmt,analyzable,showProfile=analyzable,crown,compact}){
 const player=l.members.find(x=>x.uid===slip.uid)||{},name=player.name||'Giocatore';
 const origin=barPickOriginEnabled(r)&&pickOrigin(slip.pickOrigin);
 const headline=origin==='random'?chanceQuips[stableHash(String(r.id)+':'+slip.uid)%chanceQuips.length]:'';
 const quip=headline?`<p class="bar-quip" data-chance-quip>«${headline}»</p>`:
  analyzable?'<p class="bar-quip" data-bar-quip><span class="bar-skeleton"></span><span class="bar-skeleton short"></span></p>':'';
 const front=`<div class="bar-who"><button type="button" class="bar-quasi" data-quasi-member="${esc(slip.uid)}" aria-label="Guarda il Quasi di ${esc(name)}">${quasiScene(player.avatar,name,{compact:true})}</button><div class="bar-id"><div class="bar-name-line"><h3>${esc(name)}${me?' <em>Tu</em>':''}</h3>${slipOriginLabel(origin)}<span data-bar-risk hidden></span></div><span class="bar-archetype" data-bar-archetype>${analyzable?'Il bar sta scrivendo il verbale…':''}</span></div>${crown?'<span class="bar-crown" title="Più pronostici giusti della giornata">🏆</span>':''}</div>${quip}${barSlipStub(r,slip,fmt,name,{compact})}`;
 const profile=showProfile?`<div class="bar-card-front pitch-flip-face pitch-flip-front" aria-hidden="false">${front}</div><div class="bar-card-back pitch-flip-face pitch-flip-back" inert aria-hidden="true" data-bar-profile><p role="status">Caricamento…</p></div><button type="button" class="bar-profile pitch-flip-button" data-pitch-flip="Profilo" data-pitch-back-label="Schedina" aria-pressed="false" data-analyze="${esc(slip.uid)}" data-round="${esc(r.id)}">${PITCH_FLIP_ICON}<span>Profilo</span></button>`:front;
 return `<article class="bar-tile${me?' is-me':''}${showProfile?' pitch-flip-card':''}" data-bar-uid="${esc(slip.uid)}"${origin?` data-pick-origin="${origin}"`:''}>${profile}</article>`;
}
export function barRoundHeader(rounds,selectedId){
 return `<header class="bar-head" data-os-header><label class="bar-round"><span class="sr-only">Giornata</span><select id="round-switch">${rounds.map(r=>`<option value="${esc(r.id)}" ${r.id===selectedId?'selected':''}>${esc(r.title)}</option>`).join('')}</select></label></header>`;
}
export function barSlipsView({l,r,uid,fmt,rounds,sourceOf,compact=false}){
 const slips=[...(r.publicSlips||[])].sort((a,b)=>(b.uid===uid)-(a.uid===uid)||(b.points||0)-(a.points||0));
 const analyzable=!(compact||r.pointsOnly||sourceOf(r)==='fantacalcio'),best=Math.max(0,...slips.map(s=>correctCount(r,s))),finished=r.matches.every(m=>m.void||m.status==='FT'),crowned=slips.filter(s=>finished&&best>0&&correctCount(r,s)===best&&slips.length>2);
 const render=slip=>barSlipCard({l,r,slip,me:slip.uid===uid,fmt,analyzable,crown:crowned.includes(slip),compact});
 const pages=compact?slips.map(render):[];
 if(!compact)for(let i=0;i<slips.length;i+=2)pages.push(`<div class="bar-slip-page">${slips.slice(i,i+2).map(render).join('')}</div>`);
 return `<section class="bar-table${compact?' fanta-other-slips':''}" aria-label="${compact?'Le altre schedine':'Le schedine del Bar'}">${barRoundHeader(rounds,r.id)}<div data-os-content ${!compact&&r.closed&&pages.length?'data-os-strip':''}>${!r.closed?'<div class="notice">Le altre schedine si aprono al calcio d’inizio della prima partita.</div>':pages.length?pages.join(''):'<div class="notice">Nessuna schedina salvata per questa giornata.</div>'}</div>${slipNotice()}</section>`;
}
// Fills the tiles as soon as the round verdicts arrive.
export function barVerdictPatch(root,players){
 if(!root)return;
 const max=Math.max(...players.map(p=>p.risk)),min=Math.min(...players.map(p=>p.risk));
 for(const p of players){
  const tileEl=root.querySelector(`[data-bar-uid="${CSS.escape(p.uid)}"]`);if(!tileEl)continue;
  const a=tileEl.querySelector('[data-bar-archetype]');if(a)a.textContent=bettorSubtitle(p);
  const q=tileEl.querySelector('[data-bar-quip]');if(q){q.hidden=false;q.textContent='«'+p.headline+'»';q.classList.add('is-ready');}
  const risk=tileEl.querySelector('[data-bar-risk]');if(risk){risk.hidden=false;risk.innerHTML=riskBadge(p.risk);}
  const who=tileEl.querySelector('.bar-who');
  if(who&&!tileEl.dataset.pickOrigin&&players.length>2&&max!==min&&!who.querySelector('.bar-badge')){const badge=p.risk===max?['🎲','Il più spericolato']:p.risk===min?['🧯','Il pompiere']:null;if(badge){const b=document.createElement('span');b.className='bar-badge';b.title=badge[1];b.textContent=badge[0];who.append(b);}}
 }
}
export function barProfileView(p,{name,avatar,slip,round,fmt}){
 const status=`${p.correct}/${p.correct+p.wrong+p.pending} prese${p.omitted?' · '+p.omitted+' saltate':''}`;
 const ticket=slip&&round?`<div class="bar-stub"><div class="bar-stub-head"><span>${slip.stake} cr${slip.odds?' · quota '+fmt(slip.odds):''}</span><span>${esc(status)}</span></div><div class="bar-bets" data-slip-match-list>${barBetTiles(round,slip,fmt,{interactive:false})}</div></div>`:'';
 return `<div class="bar-dossier"><button type="button" class="bar-dossier-quasi" aria-label="Guarda il Quasi di ${esc(name)}">${quasiScene(avatar,name,{eager:true})}</button><div class="bar-dossier-identity"><h3 class="bar-dossier-name">${esc(name)}</h3>${riskBadge(p.risk)}</div><p class="bar-dossier-subtitle">${esc(bettorSubtitle(p))}</p><blockquote class="bar-dossier-quip">«${esc(p.headline)}»</blockquote>${ticket}</div>`;
}

const preferredSlipCardHeight=248;
let layoutObserver;
export function bindBarSlipPages(root){
 layoutObserver?.disconnect();
 const track=root?.querySelector('[data-os-strip]');
 if(!track||typeof ResizeObserver==='undefined')return;
 const cards=[...track.querySelectorAll('.bar-tile')];
 if(!cards.length)return;
 let pageSize=2;
 layoutObserver=new ResizeObserver(()=>{
  const page=track.firstElementChild;
  if(!track.classList.contains('os-track')||!page)return;
  const style=getComputedStyle(page);
  const gap=parseFloat(style.rowGap)||0;
  const cols=Number(style.getPropertyValue('--bar-slip-columns'))||1;
  const available=page.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
  if(available<=0)return;
  const rows=Math.max(Math.ceil(2/cols),Math.floor((available+gap)/(preferredSlipCardHeight+gap)));
  track.style.setProperty('--bar-slip-rows',rows);
  const next=cols*rows;
  if(next===pageSize)return;
  const oldIndex=Math.round(track.scrollLeft/Math.max(1,track.clientWidth))*pageSize;
  pageSize=next;
  const pages=[];for(let i=0;i<cards.length;i+=pageSize){const group=document.createElement('div');group.className='bar-slip-page';group.append(...cards.slice(i,i+pageSize));pages.push(group);}
  track.replaceChildren(...pages);track.scrollLeft=Math.floor(oldIndex/pageSize)*track.clientWidth;
 });
 layoutObserver.observe(track);
}
