import {eventLocked} from './slip-events.mjs';

export const barBasicPicks=['1','X','2'];
export const pickOrigin=value=>value==='random'||value==='manual'?value:undefined;

export function barPickOriginEnabled(round){
 if(!round||round.source==='fantacalcio'||round.provider==='Leghe Fantacalcio'||round.pointsOnly)return false;
 const official=/^seriea:(\d+):(\d+)$/.exec(round.sourceId||'')||
  /^seriea:(\d+):(\d+):\d+$/.exec(round.matches?.[0]?.id||'');
 const season=Number(official?.[1]??round.season),number=Number(official?.[2]??round.number);
 return season>2026||season===2026&&number>=14;
}

export function eligibleRandomPicks(round,now=Date.now()){
 if(!barPickOriginEnabled(round)||round.preview)return [];
 return (round.matches||[]).flatMap(match=>{
  if(eventLocked(round,match,now))return [];
  const options=barBasicPicks.filter(key=>Number.isFinite(match.odds?.[key])&&match.odds[key]>1);
  return options.length?[[match.id,options]]:[];
 });
}

export const pickOriginChanged=(round,value)=>barPickOriginEnabled(round)&&!!pickOrigin(value)&&value!==round.slip?.pickOrigin;

export function selectionOrigin(round,previous,input,now=Date.now()){
 if(!barPickOriginEnabled(round))return undefined;
 const requested=pickOrigin(input.pickOrigin),prior=pickOrigin(previous?.pickOrigin);
 const entries=Object.entries(input.picks||{});
 const same=previous&&Object.keys(previous.picks||{}).length===entries.length&&entries.every(([id,value])=>previous.picks?.[id]===value);
 if(!requested)return same?prior:'manual';
 if(requested==='manual')return requested;
 return entries.every(([id,key])=>{
  if(!barBasicPicks.includes(key))return false;
  const match=round.matches.find(m=>m.id===id);
  return match&&(eventLocked(round,match,now)?prior==='random':Number.isFinite(match.odds?.[key])&&match.odds[key]>1);
 })?'random':'manual';
}
