import {groupMatches} from '../match-layout.mjs';
import {calendarSections} from './calendar-order.mjs';
import {clubShirt} from './club-crest.mjs';
import {esc} from './fanta/formato.mjs';
import {sameClub} from './fanta/maglie.mjs';
import {fitTeamName} from './fanta/team-name.mjs';
import {calendarRound,roundCalendar} from './round-calendar.mjs';
import {barKickoff,inlineResultView} from './slip-results.mjs';
import {patchRegion} from './live-channel.mjs';

const finalStatuses=new Set(['FT','AET','PEN','AWD','WO']);
const liveStatuses=new Set(['LIVE','1H','HT','2H','ET','BT','P','INT']);
const cancelledStatuses=new Set(['CANC','ABD','VOID']);
const statusLabels={PST:'Rinviata',SUSP:'Sospesa',PENDING_FINAL:'Finale in attesa'};
const calendarDate=new Intl.DateTimeFormat('it-IT',{
 weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Rome'
});
const validScore=score=>Array.isArray(score)&&score.length===2&&score.every(n=>Number.isInteger(n)&&n>=0);
const finalScore=match=>finalStatuses.has(match.status)&&validScore(match.score)?match.score:null;
export const calendarMatchTab=match=>liveStatuses.has(match.status)?'cronaca':'formazioni';

function matchRow(match){
 const {home,away}=match,score=finalScore(match),live=liveStatuses.has(match.status);
 const liveResult=live?inlineResultView({status:'LIVE',liveScore:validScore(match.liveScore)?match.liveScore:null,clock:match.clock}):'';
 const {kickoff,timeLabel}=barKickoff(match);
 const status=statusLabels[match.status]||(match.void||cancelledStatuses.has(match.status)?'Annullata':'');
 const pending=status?`<small>${esc(status)}</small>`:timeLabel?`<time datetime="${esc(kickoff)}">${esc(timeLabel)}</time>`:'';
 return `<li><button type="button" class="fanta-cal-match${live?' is-live':''}" data-bar-calendar-match="${esc(match.id)}">
  <span class="fanta-cal-team">${clubShirt(home,{vs:away,home:true})}${fitTeamName(home)}</span>
  <span class="fanta-cal-score">${liveResult||(score?`<strong>${score.join('–')}</strong>`:pending)}</span>
  <span class="fanta-cal-team is-away">${fitTeamName(away)}${clubShirt(away,{vs:home,home:false})}</span>
 </button></li>`;
}

function datesAndMatches(round){
 return groupMatches(round.matches,match=>match.kickoff||match.officialKickoff).map(({key,matches})=>{
  const reference=key==='unknown';
  const date=reference?round.date:key;
  const heading=Number.isFinite(Date.parse(date))?`<li><h3 class="ticket-day">${reference?'Data del turno · ':''}<time datetime="${esc(date)}">${esc(calendarDate.format(new Date(date)))}</time></h3></li>`:'';
  return heading+matches.map(matchRow).join('');
 }).join('');
}

function calendarModel(calendar,{openRound=null,teams=[],collapsedRounds,now=Date.now()}={}){
 const source=calendar?.rounds||[],filtered=teams.length>0;
 const current=calendarSections(source,calendar,new Date(now)).find(group=>group.kind==='current')?.rounds[0]?.number;
 const rounds=[...source].sort((a,b)=>a.number-b.number).flatMap(round=>{
  const matches=round.matches||[],complete=matches.length>0&&matches.every(match=>finalScore(match)||match.void||cancelledStatuses.has(match.status));
  const started=matches.some(match=>finalScore(match)||liveStatuses.has(match.status)||match.status==='PENDING_FINAL');
  const visible=filtered?matches.filter(match=>teams.some(name=>sameClub(name,match.home)||sameClub(name,match.away))):matches;
  return filtered&&!visible.length?[]:[{...round,matches:visible,state:complete?'calcolata':started?'in-corso':'futura',stateLabel:complete?'Conclusa':undefined}];
 });
 const open=filtered?new Set(rounds.filter(round=>!collapsedRounds?.has(round.number)).map(round=>round.number)):
  openRound??rounds.find(r=>r.number===current&&r.state!=='calcolata')?.number;
 return {rounds,filtered,options:{bar:true,current,open,rows:datesAndMatches}};
}

function renderCalendar({rounds,filtered,options}){
 const content=rounds.length?roundCalendar(rounds,options):
  '<p class="fanta-note">'+(filtered?'Nessuna partita per le squadre selezionate.':'Calendario di Serie A in aggiornamento.')+'</p>';
 return `<section class="fanta-block is-first" aria-label="Calendario di Serie A">${content}</section>`;
}

export function serieACalendar(calendar,options){
 return renderCalendar(calendarModel(calendar,options));
}

const calendarRevisions=new WeakMap();
export function patchSerieACalendar(track,calendar,state){
 const model=calendarModel(calendar,state),{rounds,options}=model;
 const {current,open}=options;
 const order=rounds.map(r=>r.number).join(',');
 const revisions=rounds.map(r=>{
  const expanded=open instanceof Set?open.has(r.number):r.number===open;
  return JSON.stringify([r.number===current,r.state,r.label,expanded,expanded?r.date:null,
   expanded?r.matches.map(m=>[m.id,m.home,m.away,m.kickoff,m.officialKickoff,m.status,m.void,m.score,m.liveScore,m.clock]):null]);
 });
 const previous=calendarRevisions.get(track);
 const cards=track.querySelector('.fanta-cal')?.children;
 if(!previous||previous.order!==order||previous.filtered!==model.filtered||cards?.length!==rounds.length){
  patchRegion(track.firstElementChild,renderCalendar(model));
 }else{
  rounds.forEach((round,index)=>{
   if(revisions[index]!==previous.revisions[index])patchRegion(cards[index],calendarRound(round,options));
  });
 }
 calendarRevisions.set(track,{order,revisions,filtered:model.filtered});
}
