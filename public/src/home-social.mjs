import {esc} from './fanta/formato.mjs';
import {fitTeamName} from './fanta/team-name.mjs';

export function homeCountdown(deadline,now=Date.now()){
 const minutes=Math.ceil((Date.parse(deadline)-now)/60000);
 if(minutes<=0||!Number.isFinite(minutes))return '';
 const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60);
 return days?days+'g '+hours+'h':hours?hours+'h '+minutes%60+'m':minutes+'m';
}

export function homeAction(cta,now,{quick=false}={}){
 return `<button type="button" class="${quick?'bar-home-quick-action secondary':'bar-home-cta primary'}" ${cta.disabled?'disabled':cta.action||''}${cta.busy?' aria-busy="true"':''}><span>${cta.warning?'<i class="home-cta-warning" aria-hidden="true"></i>':''}${esc(cta.label)}</span>
  <span>${cta.deadline?`<span data-dashboard-countdown data-deadline="${esc(cta.deadline)}"${cta.waiting?' data-waiting':''}>${cta.waiting?'tra ':''}${homeCountdown(cta.deadline,now)}</span>`:''}${cta.disabled?'':' <span aria-hidden="true">→</span>'}</span></button>`;
}

function homeRoundCard(round){
 if(!round)return '';
 const {live,title,value,valueClass,opponent,results,segments,segmentLabel,footer,action}=round;
 return `<button type="button" class="bar-home-last${live?' bar-home-live':''}" ${action}>
  <span class="bar-home-last-top"><b>${live?'<i class="bar-home-live-dot" aria-hidden="true"></i>':''}${esc(title)}</b>${value?`<strong class="${valueClass||''}">${esc(value)}</strong>`:results?`<span class="bar-home-round-arrow" aria-hidden="true">›</span>`:''}</span>
  ${opponent?`<span class="home-last-opponent"><span>vs</span>${fitTeamName(opponent)}</span>`:''}
  ${results?.length?`<span class="bar-home-results">${results.map(result=>`<span class="bar-home-result${result.live?' is-live':''}"><span>${esc(result.home)} – ${esc(result.away)}</span><strong aria-label="${result.live?'Parziale ':''}${result.score.join(' a ')}">${result.score.join('–')}</strong></span>`).join('')}</span>`:''}
  ${segments?.length?`<span class="bar-home-segments" style="--segments:${segments.length}" aria-label="${esc(segmentLabel||'Esiti')}">${segments.map(item=>`<i class="is-${item.state}" role="img" aria-label="${esc(item.label)}"></i>`).join('')}</span>`:''}
  ${footer||''}</button>`;
}

export function socialHome({mode,stories,hero,live,last,cta,now,reminder='',secondary=''}){
 return `<section class="bar-home-social${mode==='fanta'?' fanta-home fanta-social-home':''}" aria-label="Home ${mode==='bar'?'del Bar':'Fanta'}">
  ${stories}
  <section class="bar-home-hero">${hero.background||''}
   <div class="bar-home-hero-copy"><h2>${esc(hero.title)}</h2><p>“${esc(hero.quote)}”</p>
   <div class="bar-home-balances">${hero.chips}</div></div>
   ${hero.art}
  </section>
  ${mode==='bar'?homeAction(cta,now)+homeRoundCard(live)+homeRoundCard(last):homeRoundCard(last)+homeAction(cta,now)}
  ${secondary}
  ${reminder}
 </section>`;
}

export function tickHomeCountdowns(root,now=Date.now()){
 let expired=false;
 for(const el of root.querySelectorAll('[data-dashboard-countdown]')){
  const remaining=homeCountdown(el.dataset.deadline,now);
  if(!remaining){expired=true;continue;}
  const label=(el.hasAttribute('data-waiting')?'tra ':'')+remaining;
  if(el.textContent!==label)el.textContent=label;
 }
 return expired;
}
