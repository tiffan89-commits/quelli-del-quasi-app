import {editablePicks,editingEventLocked} from './slip-state.mjs';
import {eligibleRandomPicks} from '../bar-pick-origin.mjs';

export const barDiceIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" stroke-width="2.8"/></svg>';
export const barBrainIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6a3 3 0 0 0-5.8-1.1 3.9 3.9 0 0 0-2.7 5.4 4 4 0 0 0 1.8 6.4 3.5 3.5 0 0 0 6.7 1.1m0-11.8a3 3 0 0 1 5.8-1.1 3.9 3.9 0 0 1 2.7 5.4 4 4 0 0 1-1.8 6.4 3.5 3.5 0 0 1-6.7 1.1V6Zm-5.8-1.1C5.7 6.5 6.1 8 7.7 9m-4.2 1.3c.9 1.7 2.4 2.3 4.1 2.1m-2.3 4.3c1.7.2 3-.5 3.5-2m9-9.8c.5 1.6.1 3.1-1.5 4.1m4.2 1.3c-.9 1.7-2.4 2.3-4.1 2.1m2.3 4.3c-1.7.2-3-.5-3.5-2"/></svg>';

export function randomBarDraft(round,picks,origin,{now=Date.now(),random=Math.random}={}){
 const choices=eligibleRandomPicks(round,now);
 if(!choices.length)return null;
 const next=editablePicks(round,picks,now),generated=new Set(choices.map(([id])=>id));
 const retainedManual=round.matches.some(match=>!generated.has(match.id)&&next[match.id]&&
  (editingEventLocked(round,match,now)?round.slip?.pickOrigin!=='random':origin!=='random'));
 for(const [id,options] of choices)next[id]=options[Math.floor(random()*options.length)];
 return {picks:next,pickOrigin:retainedManual?'manual':'random'};
}

export async function animateBarRandomChoices(getRoot,ids,active){
 if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const sequences=new Map();
 const shuffled=keys=>keys.map(key=>[Math.random(),key]).sort((a,b)=>a[0]-b[0]).map(([,key])=>key);
 const featured='is-random-flash';
 try{
  for(const [frame,delay] of [105,105,110,115,125,140,155,185,225,270,285].entries()){
   if(!active())return;
   for(const row of getRoot()?.querySelectorAll('[data-match-card]')||[]){
    const id=row.dataset.matchCard;
    if(!ids.has(id))continue;
    const buttons=[...row.querySelectorAll('.v2-odds-main button')];
    if(!buttons.length)continue;
    if(sequences.get(id)?.length!==buttons.length||frame%buttons.length===0)sequences.set(id,shuffled(buttons.map((_,i)=>i)));
    const mark=sequences.get(id)[frame%buttons.length];
    buttons.forEach((button,index)=>button.classList.toggle(featured,index===mark));
   }
   await new Promise(resolve=>setTimeout(resolve,delay));
  }
 }finally{
  getRoot()?.querySelectorAll('.'+featured).forEach(button=>button.classList.remove(featured));
 }
}
