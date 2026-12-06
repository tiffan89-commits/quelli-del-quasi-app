import {clubShirt} from './club-crest.mjs';
import {esc} from './fanta/formato.mjs';
import {sameClub} from './fanta/maglie.mjs';
import {openSiteOverlay} from './site-overlay.mjs';

export function barCalendarTeams(calendar){
 const names=new Set();
 for(const round of calendar?.rounds||[])for(const match of round.matches||[]){
  if(match.home)names.add(match.home);
  if(match.away)names.add(match.away);
 }
 const teams=[];
 for(const name of names)if(!teams.some(other=>sameClub(name,other)))teams.push(name);
 return teams.sort((a,b)=>a.localeCompare(b,'it'));
}

export function barCalendarFilter(teams){
 const count=teams.length;
 const label=count?'Filtra per squadre. Selezionate: '+teams.join(', '):'Filtra per squadre';
 return `<div class="bar-calendar-filter"><div class="bar-calendar-filter-actions${count?' is-filtered':''}">
  <button type="button" id="bar-calendar-filter-toggle" data-calendar-filter-open aria-label="${esc(label)}" aria-haspopup="dialog" aria-expanded="false">
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10m-7 6h4"/></svg>
   <span>Filtra${count?' · '+count:''}</span>
  </button>
  ${count?'<button type="button" data-calendar-filter-clear aria-label="Rimuovi filtro squadre">×</button>':''}
 </div></div>`;
}

function openTeamFilter(trigger,teams,selected,onApply){
 const dialog=trigger.ownerDocument.createElement('dialog');
 dialog.className='live-player-dialog bar-calendar-teams-sheet';
 dialog.setAttribute('aria-labelledby','bar-calendar-teams-title');
 dialog.innerHTML=`<div class="live-player-dialog-body bar-calendar-teams-body">
  <div class="v2-sheet-handle" data-sheet-grip aria-hidden="true"></div>
  <header class="live-player-heading"><h2 id="bar-calendar-teams-title">Squadre</h2>
   <button type="button" class="secondary match-nav-button" data-calendar-teams-close aria-label="Chiudi selettore squadre" autofocus>×</button>
  </header>
  <fieldset class="bar-calendar-team-options" data-overlay-scroll>
   <legend class="sr-only">Squadre da visualizzare</legend>
   ${teams.map(name=>`<label class="bar-calendar-team-option">${clubShirt(name)}<span>${esc(name)}</span>
    <input type="checkbox" value="${esc(name)}"${selected.some(team=>sameClub(team,name))?' checked':''}>
   </label>`).join('')}
  </fieldset>
  <button type="button" class="primary bar-calendar-teams-apply" data-calendar-teams-apply>Mostra partite</button>
 </div>`;
 trigger.setAttribute('aria-expanded','true');
 const close=openSiteOverlay(dialog,trigger);
 dialog.addEventListener('close',()=>trigger.setAttribute('aria-expanded','false'),{once:true});
 dialog.querySelector('[data-calendar-teams-close]').onclick=close;
 dialog.querySelector('[data-calendar-teams-apply]').onclick=()=>{
  onApply([...dialog.querySelectorAll('input:checked')].map(input=>input.value));
  close();
 };
}

export function bindBarCalendarFilter(root,calendar,selected,apply){
 root.onclick=event=>{
  const trigger=root.querySelector('[data-calendar-filter-open]');
  if(event.target.closest('[data-calendar-filter-clear]')){
   apply([]);
   trigger.focus({preventScroll:true});
  }else if(event.target.closest('[data-calendar-filter-open]')){
   const teams=barCalendarTeams(calendar());
   if(teams.length)openTeamFilter(trigger,teams,selected(),apply);
  }
 };
}
