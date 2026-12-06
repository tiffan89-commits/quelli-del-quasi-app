import {predictionStatus} from '../prediction.mjs';
import {editingEventLocked} from './slip-state.mjs';
import {orderSlipMatches} from '../match-layout.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kickoffFormatter=new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',weekday:'short',day:'numeric',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'});
export const hasFinalScore=m=>m.status!=='LIVE'&&Array.isArray(m.score);
export const awaitingFinal=m=>m.status==='PENDING_FINAL';
export function barKickoff(m){
 const kickoff=m.kickoff||m.officialKickoff;
 const matchLabel=m.home+' – '+m.away;
 if(!Number.isFinite(Date.parse(kickoff)))return {kickoff:'',label:'',timeLabel:'',dayLabel:'',matchLabel};
 const parts=Object.fromEntries(kickoffFormatter.formatToParts(new Date(kickoff)).map(({type,value})=>[type,value]));
 const weekday=parts.weekday[0].toUpperCase()+parts.weekday.slice(1).replace(/\.$/,'');
 const label=[weekday,parts.day,parts.month.replace(/\.$/,''),parts.year,parts.hour+':'+parts.minute].join(' ');
 return {kickoff,label,timeLabel:parts.hour+':'+parts.minute,
  dayLabel:[weekday,parts.day,parts.month.replace(/\.$/,'')].join(' ').toUpperCase(),matchLabel:hasFinalScore(m)?matchLabel:matchLabel+' · '+label};
}
export function inlineResultView(m){
 if(awaitingFinal(m))return '<small>Finale in attesa</small>';
 const live=m.status==='LIVE',score=live?m.liveScore:m.score;
 if(!live&&!Array.isArray(score))return '';
 return `${live?'<span class="inline-live"><i aria-hidden="true"></i>LIVE</span>':''}<b class="inline-score${live?'':' is-final'}">${Array.isArray(score)?score.map(esc).join(' – '):'—'}</b>${live&&m.clock?'<small>'+esc(m.clock)+'</small>':''}`;
}
export function increasedScore(before,after){return Array.isArray(before)&&Array.isArray(after)&&after.some((n,i)=>Number.isInteger(n)&&n>before[i]);}
function reorderSlipRows(root,round){
 const lists=[...(root.matches?.('[data-slip-match-list]')?[root]:[]),...root.querySelectorAll('[data-slip-match-list]')];
 const doc=root.ownerDocument||root,focused=doc.activeElement;
 const rowId=el=>el.dataset.matchCard||el.dataset.resultRow||
  (el.classList.contains('v2-match-row')?el.querySelector('[data-match-card]')?.dataset.matchCard:null);
 for(const list of lists){
  const ticket=list.classList.contains('ticket-matches');
  const ordered=orderSlipMatches(round.matches,{liveFirst:!ticket||list.closest('[data-slip-source]')?.dataset.slipSource==='fantacalcio'});
  const groups=new Map();
  if(ticket)for(const m of ordered){
   const day=barKickoff(m).dayLabel;
   if(!groups.has(day))groups.set(day,[]);
   groups.get(day).push(m);
  }
  const rows=[...list.children].filter(rowId);
  const byId=new Map(rows.map(el=>[rowId(el),el]));
  let anchor=rows[0];
  for(const row of (ticket?[...groups.values()].flat():ordered).map(m=>byId.get(String(m.id))).filter(Boolean)){
   if(row!==anchor)list.insertBefore(row,anchor);
   else anchor=row.nextSibling;
  }
  for(const [day,matches] of groups)matches.forEach((m,i)=>{
   const heading=byId.get(String(m.id))?.querySelector('.ticket-day');
   if(heading){heading.hidden=i>0;heading.textContent=day||'DATA DA DEFINIRE';}
  });
 }
 // Moving a row keeps its controls and handlers; restore focus if the browser blurs it on insertion.
 if(focused?.isConnected&&doc.activeElement!==focused)focused.focus?.({preventScroll:true});
}
function paintPickOutcome(control,outcome){
 for(const c of ['pick-winning','pick-losing'])control.classList.toggle(c,outcome?.className===c);
 if(!control.closest('.ticket-match'))return;
 const marker=control.querySelector('.ticket-outcome');
 if(!outcome){marker?.remove();return;}
 const symbol=outcome.winning?'✓':'×';
 if(marker){if(marker.textContent!==symbol)marker.textContent=symbol;return;}
 const span=control.ownerDocument.createElement('span');
 span.className='ticket-outcome';
 span.setAttribute('aria-hidden','true');
 span.textContent=symbol;
 control.append(span);
}
export function patchSlipResults(root,round,picks,closed){
 for(const row of root.querySelectorAll('[data-match-card],[data-result-row]')){
  const m=round.matches.find(m=>m.id===(row.dataset.matchCard||row.dataset.resultRow));if(!m)continue;
  const time=row.querySelector('.slip-match-kickoff');
  if(time){
   const {kickoff,label,timeLabel,matchLabel}=barKickoff(m);
   if(time.getAttribute('datetime')!==kickoff){
    time.setAttribute('datetime',kickoff);time.textContent=time.classList.contains('ticket-time')?timeLabel:label;
   }
   time.hidden=!label||hasFinalScore(m)||awaitingFinal(m);
   time.closest('button')?.setAttribute('aria-label',matchLabel);
  }
  const score=m.status==='LIVE'?m.liveScore:m.score,previous=row.dataset.resultScore?JSON.parse(row.dataset.resultScore):null;
  const result=row.querySelector('[data-inline-result]');if(result){const html=inlineResultView(m);if(result.innerHTML!==html)result.innerHTML=html;}
  const status=row.querySelector('[data-match-status]');if(status&&row.closest('[data-slip-source]')?.dataset.slipSource!=='seriea'&&(m.status==='LIVE'||hasFinalScore(m)))status.textContent=m.status==='LIVE'?'In corso':'';
  if(increasedScore(previous||(m.status==='LIVE'?[0,0]:null),score)){
   row.classList.remove('goal-flash');void row.offsetWidth;row.classList.add('goal-flash');
   row.addEventListener('animationend',()=>row.classList.remove('goal-flash'),{once:true});
  }
  row.dataset.resultScore=JSON.stringify(score||null);
  const locked=round.eventBetting?editingEventLocked(round,m):closed;
  const pick=row.hasAttribute('data-saved-pick')?row.dataset.savedPick:round.eventBetting&&locked?round.slip?.picks?.[m.id]:picks[m.id],f=predictionStatus(m,pick,locked);
  if(row.classList.contains('bar-bet')){row.classList.toggle('win',!!f?.winning);row.classList.toggle('lose',!!f&&!f.winning);}
  for(const b of row.querySelectorAll('[data-pick]')){paintPickOutcome(b,b.dataset.value===pick?f:null);if(locked)b.disabled=true;}
  const extra=row.querySelector('[data-v2-more]');
  if(extra)paintPickOutcome(extra,pick&&!['1','X','2'].includes(pick)?f:null);
  const feedback=row.querySelector('[data-pick-feedback]');if(feedback){const html=f?`<p class="pick-feedback ${f.className}" role="status"><b>${f.winning?'✓':'✕'} ${esc(pick)} · ${f.label}</b><small>${f.note}</small></p>`:'';if(feedback.innerHTML!==html)feedback.innerHTML=html;}
  const check=row.querySelector('[data-result-check]');if(check)check.textContent=f?(f.winning?'✓':'✕'):'';
  const saved=row.querySelector('[data-result-pick]');if(saved){saved.classList.remove('win','lose');for(const c of ['pick-winning','pick-losing'])saved.classList.toggle(c,f?.className===c);}
 }
 reorderSlipRows(root,round);
}

export function slipNotice(missingOdds=false){
 return '<p class="tiny muted slip-play-note" data-os-footer'+(missingOdds?'':' hidden')+'>? = Quota in arrivo</p>';
}
