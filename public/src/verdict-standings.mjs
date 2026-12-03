import {predictionStatus} from '../prediction.mjs';
import {slipPointTerms} from '../scoring.mjs';
import {orderSlipMatches} from '../match-layout.mjs';

const kickoff=match=>Date.parse(match.officialKickoff||match.kickoff);
const final=match=>match.status==='FT'||!match.status;
const cents=points=>Math.round(points*100);

export function verdictSlips(data,round){
 if(!round?.closed&&!round?.settled)return [];
 const slips=round.publicSlips||[];
 const archive=round.settled&&data?.history?.find(entry=>entry.id===round.id)?.players;
 if(!archive?.length)return round.settled?slips.filter(slip=>slip.pointsSettled||slip.settled):slips;
 const stored=new Map(slips.map(slip=>[slip.uid,slip]));
 const players=archive.map(slip=>({pointsSettled:true,creditsSettled:!round.pointsOnly,...slip,...stored.get(slip.uid),points:slip.points}));
 const known=new Set(players.map(slip=>slip.uid));
 return [...players,...slips.filter(slip=>!known.has(slip.uid)&&(slip.pointsSettled||slip.settled))];
}

function calculate(round,matches,slip){
 let points=0;
 const segments=matches.map(match=>{
  const pick=slip.picks?.[match.id];
  const voided=match.void||slip.voidPicks?.includes(match.id);
  const result=!voided&&(final(match)||match.status==='LIVE')?predictionStatus(match,pick,true):null;
  if(result){
   const terms=slipPointTerms({...round,rules:round.rules||{}},match,slip);
   points+=(result.winning?terms.correct:terms.wrong)||0;
  }
  const state=result?(result.winning?'yes':'no'):'pending';
  const text=voided?'Annullata':!pick?'Nessuna scelta':result?(result.winning?'Presa':'Sbagliata')+(result.live?' per ora':''):'In attesa';
  return {state,live:!!result?.live,selected:!!pick&&!voided,label:match.home+' – '+match.away+' · '+text};
 });
 return {points:cents(points),segments};
}

export function verdictStandings(data,round,members){
 const slips=verdictSlips(data,round);
 if(!slips.length)return [];
 const matches=orderSlipMatches(round.matches||[],{liveFirst:false});
 const completed=matches.filter(match=>!match.void&&final(match)&&Array.isArray(match.score));
 // The final comparison spans the day from its first completed match window.
 // The same baseline can be reconstructed for archived results.
 const running=!round.settled&&matches.some(match=>!match.void&&match.status==='LIVE'&&Array.isArray(match.liveScore));
 const times=completed.map(kickoff).filter(Number.isFinite);
 const first=Math.min(...times),last=Math.max(...times);
 const baseline=round.settled?completed.filter(match=>first<last&&kickoff(match)===first):
  running?completed:completed.filter(match=>kickoff(match)<last);
 const byId=new Map(members.map(member=>[member.uid,member]));
 const rows=slips.map(slip=>{
  const member=byId.get(slip.uid);
  const current=calculate(round,matches,slip);
  return {...current,uid:slip.uid,name:member?.name||'Giocatore',ticket:!!slip.picks,
   points:(round.settled||slip.pointsSettled)&&Number.isFinite(slip.points)?cents(slip.points):current.points,
   before:baseline.length?calculate(round,baseline,slip).points:null};
 }).sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name,'it'));
 let rank=0;
 return rows.map((row,index)=>{
  if(index===0||row.points!==rows[index-1].points)rank=index+1;
  const change=row.before==null?0:1+rows.filter(other=>other.before>row.before).length-rank;
  return {...row,rank,change,points:row.points/100};
 });
}

export function trackVerdictMovement(previous,key,rows){
 const positions=new Map(rows.map(row=>[row.uid,row.rank]));
 if(previous?.key!==key)return {key,positions,changes:null};
 if(positions.size===previous.positions.size&&rows.every(row=>previous.positions.get(row.uid)===row.rank))return previous;
 const changes=new Map(rows.map(row=>[row.uid,previous.positions.has(row.uid)?previous.positions.get(row.uid)-row.rank:0]));
 return {key,positions,changes};
}
