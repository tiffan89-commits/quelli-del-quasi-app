import {quasiHomeBackdrop,quasiMascot} from './quasi-scene.mjs';
import {barBetTiles,barRoundHeader} from './bar-slips.mjs';
import {verdictSlips,verdictStandings} from './verdict-standings.mjs';
import {esc} from './fanta/formato.mjs';
import {predictionStatus} from '../prediction.mjs';
import {isSerieALive} from '../serie-a-standings.mjs';
import {isClosed,sourceOf} from './slip-state.mjs';
import {stableHash} from './reward-catalog.mjs';
import {renderPitchFlip,setPitchFlip} from './lineup-pitch.mjs';
import {bindSwipeBack} from './match-page.mjs';
import {pageMetrics} from './one-screen.mjs';
function settledPlayers(data,round){
 const published=data?.history?.find(h=>h.id===round.id);
 if(published)return published.players||[];
 if(!round.settled)return [];
 const matches=(round.matches||[]).filter(m=>!m.void);
 if(!matches.length||matches.some(m=>m.status&&m.status!=='FT'||!Array.isArray(m.score)))return [];
 return (round.publicSlips||[]).filter(s=>(s.pointsSettled||s.settled)&&Number.isFinite(s.points)).map(s=>{
  const correct=matches.filter(m=>predictionStatus(m,s.picks?.[m.id],true)?.winning).length;
  return {...s,correct,total:matches.length,wrong:matches.length-correct};
 });
}

export function verdictRanking({league,source,competitionKey,round,userId,standings,esc,fmt}){
 const heading='<h2>Classifica punti di giornata</h2>';
 const data=source==='fantacalcio'?league.community?.competitions?.[competitionKey]:league.community?.seriea;
 const players=standings??verdictStandings(data,round,league.members);
 const started=round?.settled||round?.closed;
 const rows=players.map(p=>{
  const picks=p.segments.filter(segment=>segment.selected).length;
  const correct=p.segments.filter(segment=>segment.state==='yes').length;
  const direction=p.change>0?'up':p.change<0?'down':'';
  const difference=Math.abs(p.change);
  const description=`${p.change>0?'Sale':'Scende'} di ${difference} ${difference===1?'posizione':'posizioni'}`;
  const tag=p.ticket?'button':'div';
  return `<div class="verdict-standing${p.uid===userId?' is-me':''}" data-ranking-user="${esc(p.uid)}" data-place="${p.rank}">
   <${tag} ${p.ticket?`type="button" id="verdict-slip-${esc(p.uid)}" data-verdict-slip="${esc(p.uid)}"`:''} class="verdict-standing-line">
    <b class="verdict-position">${p.rank}</b>
    <span class="verdict-standing-player">
     <span class="verdict-standing-name">${esc(p.name)}${p.uid===userId?' <span class="pill">TU</span>':''}</span>
     <span class="bar-home-segments" style="--segments:${Math.max(1,p.segments.length)}" aria-label="${correct} ${correct===1?'pronostico corretto':'pronostici corretti'} su ${picks}">${p.segments.map(segment=>`<i class="is-${segment.state}${segment.live?' is-live':''}" title="${esc(segment.label)}" aria-hidden="true"></i>`).join('')}</span>
    </span>
    <span class="verdict-standing-score"><b>${fmt(p.points)} <small>pt</small></b><small>${correct}/${picks}${direction?` <span class="verdict-move ${direction}" aria-label="${description}" title="${description}">${p.change>0?'↑':'↓'}${difference}</span>`:''}</small></span>
    ${p.ticket?'<span class="verdict-standing-open" aria-hidden="true">›</span>':''}
   </${tag}>
  </div>`;
 }).join('');
 const live=started&&!round.settled&&round.matches?.some(isSerieALive);
 const state=!started?'':round.settled?(players.some(player=>player.change)?'Sorpassi finali':''):live?'LIVE':'Parziale';
 return `<section class="verdict-ranking"><div class="verdict-ranking-heading">${heading}${state?`<small class="verdict-stage${live?' is-live':round.settled?'':' is-partial'}"${round.settled?' title="Confronto con la classifica dopo il primo gruppo di partite"':''}>${state}</small>`:''}</div><div class="verdict-sheet">${rows||`<p class="muted">${started?'Nessuna schedina salvata per questa giornata.':'Le schedine e la classifica si aprono al calcio d’inizio della prima partita.'}</p>`}</div></section>`;
}

export function verdictView({league,source,competitionKey,round,rounds,flipped,userId,standings,esc,fmt}){
 const front=verdictRanking({league,source,competitionKey,round,userId,standings,esc,fmt});
 const back=communityView(league,source,esc,fmt,competitionKey,round);
 return `<section class="bar-table verdict-table" aria-label="Verdetto di giornata">
  ${round?barRoundHeader(rounds,round.id):''}
  <div class="verdict-content" data-os-content data-os-flow>
   ${renderPitchFlip(front,back,'Riepilogo',flipped,'Classifica')}
   <nav class="verdict-pages" aria-label="Pagine della figurina" hidden>
    <button type="button" data-verdict-page="-1" aria-label="Pagina precedente">‹</button>
    <span role="status"></span>
    <button type="button" data-verdict-page="1" aria-label="Pagina successiva">›</button>
   </nav>
  </div>
 </section>`;
}

export function bindVerdictCard(content,onFlip){
 const card=content.querySelector('.pitch-flip-card'),button=card.querySelector('.pitch-flip-button');
 const pages=content.querySelector('.verdict-pages');
 const [previous,label,next]=pages.children;
 const flipped=()=>button.getAttribute('aria-pressed')==='true';
 const active=()=>card.querySelector('.pitch-flip-face:not([inert]) .verdict-sheet');
 const position=sheet=>pageMetrics(sheet.scrollWidth,sheet.clientWidth,sheet.scrollLeft);
 const sync=()=>{
  if(!content.isConnected)return disconnect();
  const {pages:total,page}=position(active());
  pages.hidden=total<2;
  previous.disabled=page===0;
  next.disabled=page+1>=total;
  const value=`${page+1} / ${total}`;
  if(label.textContent!==value)label.textContent=value;
 };
 const flip=()=>{
  const back=!flipped();
  setPitchFlip(button,back);
  onFlip(back);
  sync();
 };
 const step=(direction,gesture=false)=>{
  const sheet=active(),{pages:total,page}=position(sheet);
  const target=page+direction;
  if(target>=0&&target<total){
   sheet.scrollLeft=target*sheet.clientWidth;
   sync();
  }else if(gesture&&(flipped()?direction>0:direction<0))flip();
 };
 button.onclick=flip;
 previous.onclick=()=>step(-1);
 next.onclick=()=>step(1);
 for(const sheet of card.querySelectorAll('.verdict-sheet'))sheet.addEventListener('scroll',sync,{passive:true});
 const gestureAllowed=e=>!e.target.closest('button:not([data-verdict-slip]),a,summary');
 bindSwipeBack(content,()=>step(-1,true),'right',gestureAllowed);
 bindSwipeBack(content,()=>step(1,true),'left',gestureAllowed);
 const resize=new ResizeObserver(sync);
 const changes=new MutationObserver(sync);
 const disconnect=()=>{resize.disconnect();changes.disconnect();};
 for(const sheet of card.querySelectorAll('.verdict-sheet'))resize.observe(sheet);
 changes.observe(card,{subtree:true,childList:true,characterData:true});
 content.ownerDocument.fonts?.ready.then(()=>{if(content.isConnected)sync();});
 sync();
 return disconnect;
}

export function recapForRound(data,round){
 if(!round||data?.recap?.round===round.id)return data?.recap||null;
 if(!round.settled)return null;
 const players=settledPlayers(data,round);
 if(!players.length)return null;
 const points=Math.max(...players.map(p=>Number(p.points)||0));
 const almost=players.filter(p=>p.wrong===1).flatMap(p=>{
  const match=round.matches.find(m=>!m.void&&predictionStatus(m,p.picks?.[m.id],true)?.winning===false);
  return match?[{...p,match:match.home+' – '+match.away,pick:p.picks[match.id],potential:p.odds?Math.round(p.odds*p.stake*100)/100:null}]:[];
 });
 return {round:round.id,title:round.title,points,winners:players.filter(p=>Number(p.points)===points).map(p=>p.uid),participants:players.length,almost,surprise:null};
}

export function creditLeaders(data,round){
 if(!round?.settled||round.pointsOnly)return null;
 const players=settledPlayers(data,round).filter(player=>
  player.creditsSettled!==false&&Number.isFinite(player.prize)&&Number.isFinite(player.stake));
 const net=player=>Math.round((player.prize-player.stake)*100);
 const best=Math.max(0,...players.map(net));
 return best>0?{credits:best/100,winners:players.filter(player=>net(player)===best).map(player=>player.uid)}:null;
}

export function verdictWinnerTitle(category,count){
 return (count===1?'Vincitore':'Vincitori')+(category==='credits'?' ai crediti':' ai punti');
}

function verdictAward(category,winners,amount,unit,nickname,esc){
 const title=verdictWinnerTitle(category,winners.length);
 const strategy=category==='credits'?'<p class="verdict-award-note"><strong>'+(winners.length===1?'Lo stratega':'Gli strateghi')+' di Wall Street.</strong> Analisi da broker, bonus immaginario.</p>':'';
 return `<section class="verdict-award" data-verdict-award="${category}">
  <h3>${title}</h3>
  <p class="verdict-award-names">${winners.map(id=>esc(nickname(id))).join(' · ')}</p>
  <strong class="verdict-award-value">${amount} <small>${unit}</small></strong>
  ${strategy}
  <button type="button" id="verdict-card-${category}" class="secondary" data-verdict-card="${category}" aria-haspopup="dialog" aria-label="Apri la cartolina ${category==='credits'?'dei crediti':'dei punti'}">Apri la cartolina <span aria-hidden="true">↗</span></button>
 </section>`;
}

function lowestScorers(players){
 const scores=players.filter(p=>Number.isFinite(p.points)).map(p=>[p.uid,Math.round(p.points*100)]);
 const lowest=Math.min(...scores.map(([,points])=>points));
 if(!scores.some(([,points])=>points>lowest))return null;
 return {points:lowest/100,users:scores.filter(([,points])=>points===lowest).map(([id])=>id)};
}
export function verdictHonours(league,source,competitionKey){
 const bar=source==='seriea';
 const data=bar?league.community?.seriea:league.community?.competitions?.[competitionKey];
 const history=new Map((data?.history||[]).map(entry=>[entry.id,entry]));
 for(const round of league.rounds||[]){
  if(!round.settled||sourceOf(round)!==source||!bar&&round.competitionKey!==competitionKey||history.has(round.id))continue;
  const summaries=new Map(settledPlayers(data,round).map(player=>[player.uid,player]));
  const players=verdictSlips(data,round).map(player=>summaries.get(player.uid)??player);
  history.set(round.id,{...round,players});
 }
 const members=new Map(league.members.map(({uid,name})=>[uid,{uid,name,days:0,correct:0,total:0,perfect:0,almost:[],worst:[]}]));
 const rounds=[...history.values()].sort((a,b)=>(Date.parse(b.kickoff)||0)-(Date.parse(a.kickoff)||0)||(b.number||0)-(a.number||0));
 for(const {title,number,players=[]} of rounds){
  const lastPlaces=new Set(bar?lowestScorers(players)?.users:[]);
  for(const player of players){
   const entry=members.get(player.uid);
   if(!entry)continue;
   const {correct=0,total=0,points=0}=player;
   entry.days++;
   entry.correct+=correct;
   entry.total+=total;
   if(player.wrong===0)entry.perfect++;
   const row={title:title||('Giornata '+(number??'—')),correct,total,points};
   if(player.wrong===1)entry.almost.push(row);
   if(lastPlaces.has(player.uid))entry.worst.push(row);
  }
 }
 return [...members.values()];
}

export function communityView(league,source,esc,fmt,competitionKey,round) {
  const data=source==='fantacalcio'?league.community?.competitions?.[competitionKey]:league.community?.seriea, recap=recapForRound(data,round),waiting=round&&isClosed(round)&&!recap;
  const name=id=>league.members.find(m=>m.uid===id)?.name || 'Giocatore';
  const bar=source==='seriea';
  const selected=round??league.rounds?.find(r=>r.id===recap?.round);
  const credits=bar&&recap?creditLeaders(data,selected):null;
  const lowest=bar&&selected?.settled?lowestScorers(verdictSlips(data,selected)):null;
  const worst=lowest?`<section class="verdict-almost verdict-worst"><h3>${lowest.users.length===1?'Peggiore di giornata':'Peggiori di giornata'}</h3>
   <div class="almost-row almost-row-heading"><strong>${lowest.users.map(id=>esc(name(id))).join(' · ')}</strong><span>${fmt(lowest.points)} ${lowest.points===1?'punto':'punti'}</span></div>
  </section>`:'';
  const awards=recap&&bar?`<div class="verdict-awards">
    ${verdictAward('points',recap.winners,fmt(recap.points),recap.points===1?'punto':'punti',name,esc)}
    ${credits?verdictAward('credits',credits.winners,'+'+fmt(credits.credits),'cr netti',name,esc):''}
   </div>`:'';
  const almost=(recap?.almost||[]).map((a,i)=>`<section class="verdict-almost" aria-label="Mancava solo quella">${i===0?'<h3>Mancava solo quella</h3>':''}<div class="almost-row"><div class="almost-row-heading"><strong>${esc(name(a.uid))}</strong><span>${a.correct}/${a.total} esiti corretti</span></div><p class="muted">${esc(a.match)} · scelta ${esc(a.pick)}</p>${a.potential!==null?`<small>Ritorno virtuale sfiorato: ${fmt(a.potential)} crediti</small>`:''}</div></section>`).join('');
  const upset=recap?.surprise;
  const surprise=upset?`<section class="verdict-surprise"><h3>La sorpresa della giornata</h3><div class="almost-row">
   <div class="almost-row-heading"><strong>${esc(upset.match)}</strong><span>${upset.score.join('–')}</span></div>
   <p class="muted">${upset.correct} su ${upset.total} hanno previsto l’esito.${upset.heroes.length===1?` Solo ${esc(name(upset.heroes[0]))} l’aveva vista arrivare.`:''}</p>
  </div></section>`:'';
  const heading=recap?esc(recap.title):waiting?esc(round.title)+' · in corso':'Il primo verdetto arriverà.';
  const body=recap?`${bar?awards:`<p class="verdict-winner">${recap.winners.map(id=>esc(name(id))).join(' · ')}</p>`}${worst}${almost}${surprise}${bar?'':'<button type="button" id="verdict-card-points" class="secondary" aria-haspopup="dialog" data-verdict-card="points">Apri la cartolina ↗</button>'}`:
   `<p class="muted">${waiting?'Il verdetto arriva dopo i risultati.':'Serve una giornata conclusa con schedine salvate.'}</p>`;
  return `<section class="verdict-recap">
   <div class="verdict-recap-heading"><h2>${heading}</h2>${recap?`<p class="verdict-participants">${bar?'':fmt(recap.points)+' punti · '}${recap.participants===1?'1 schedina':recap.participants+' schedine a confronto'}</p>`:''}</div>
   <div class="verdict-sheet">
    ${body}
    <button type="button" id="open-verdict-honours" class="secondary verdict-honours" data-open-verdict-honours aria-haspopup="dialog">Albo del Bar <span aria-hidden="true">›</span></button>
   </div>
  </section>`;
}
export function createVerdictCard(league,source,competitionKey,selected,roundId,{embedded=false,category='points'}={}){
 const data=source==='fantacalcio'?league.community?.competitions?.[competitionKey]:league.community?.seriea;
 const round=league.rounds?.find(r=>r.id===(roundId||data?.recap?.round)),recap=recapForRound(data,round);if(!recap||!round||!isClosed(round))return '<p>La cartolina arriva con i risultati della giornata.</p>';
 const award=category==='credits'?creditLeaders(data,round):recap;
 const winners=award?.winners||[];
 if(!winners.length)return '<p>La cartolina arriva con i risultati della giornata.</p>';
 const uid=winners.includes(selected)?selected:winners[0],member=league.members.find(m=>m.uid===uid),row=settledPlayers(data,round).find(p=>p.uid===uid),slip=round.publicSlips?.find(p=>p.uid===uid)||row;
 const number=n=>new Intl.NumberFormat('it-IT',{maximumFractionDigits:2}).format(Number(n)||0);
 const quip=embedded?POSTCARD_QUIPS[stableHash([league.id,round.id,uid].join(':'))%POSTCARD_QUIPS.length]:postcardQuip();
 const picker=!embedded&&winners.length>1?`<div class="v2-chips">${winners.map(id=>`<button type="button" class="v2-chip" data-verdict-player="${esc(id)}" aria-pressed="${id===uid}">${esc(league.members.find(m=>m.uid===id)?.name||'Giocatore')}</button>`).join('')}</div>`:'';
 const name=member?.name||'Il protagonista',stake=number(slip?.stake??row?.stake);
 const points=row?.points??recap.points;
 const score=category==='credits'?'+'+number(award.credits)+' cr netti':number(points)+(points===1?' punto':' punti');
 return `<article class="verdict-postcard" data-verdict-award="${category}">
  <div class="postcard-winner">${quasiHomeBackdrop(member?.avatar)}
   <div class="postcard-copy">
    ${embedded?'':`<h2>${verdictWinnerTitle(category,winners.length)}</h2>`}
    <p class="postcard-context">${esc(league.name)} · ${esc(round.title)}</p>
    <p class="postcard-score">${score} <small>· ${number(row?.correct)}/${number(row?.total)} prese</small></p>
    <p class="postcard-quip">«${esc(quip)}»</p>
   </div>
   ${quasiMascot(member?.avatar,name,{editable:false})}
  </div>${picker}
  <div class="bar-stub"><div class="bar-stub-head"><span>Schedina vincente</span><span>Puntata ${stake} cr</span></div><div class="bar-bets postcard-bets">${barBetTiles(round,slip||{picks:{}},number,{interactive:false})}</div></div>
  <div class="postcard-totals"><small>Crediti virtuali</small><span>Ritorno <b>${number(slip?.prize??row?.prize)} cr</b></span></div>
 </article>`;
}
const POSTCARD_QUIPS=['Ha indovinato la schedina. Ora cercherà di spiegarci anche la fusione nucleare.','Una giornata da fenomeno, dodici screenshot nel gruppo. Il vero malus è sopportarlo.','La modestia l’ha lasciata in panchina. Naturalmente ha fatto doppietta.','Il bar ha chiesto il controllo antidoping. Cercavano solo il tovagliolo con i pronostici.','Aveva studiato tutto. Soprattutto dove tenere il cornetto portafortuna.','Ha battuto tutti. Tranne il record di minuti passati a dire «ve l’avevo detto».','Per una volta il pallone era rotondo dalla sua parte. Adesso vuole il monumento.','Il Nobel per la schedina non esiste. Ha già mandato un reclamo.','Oggi oracolo, ieri chiedeva se il pareggio si giocasse con la X.','Ha previsto tutto. Tranne che nessuno gli offrirà da bere dopo questa sceneggiata.','Mettetevi comodi: il discorso di ringraziamento dura più dei recuperi.','È passato da quasi fenomeno a fenomeno quasi insopportabile.'];
let lastQuip=-1;
export function postcardQuip(random=Math.random){let i=Math.floor(random()*POSTCARD_QUIPS.length);if(i===lastQuip)i=(i+1)%POSTCARD_QUIPS.length;lastQuip=i;return POSTCARD_QUIPS[i];}
