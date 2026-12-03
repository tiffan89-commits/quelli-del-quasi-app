import {fantasyGroup} from './fantasy-accounts.mjs';
export function rankingRow({uid,name,rank,value,unit,isMe,balance='',expandable=false},esc,fmt){
 const attrs=`class="rankrow${isMe?' is-me':''}" data-ranking-user="${esc(uid)}"`;
 const row=`<b class="green">${rank}</b><div>${esc(name)}${isMe?' <span class="pill">TU</span>':''}</div><b>${fmt(value)} <span class="tiny muted">${unit}</span></b>`;
 return expandable?`<details ${attrs}><summary>${row}</summary>${balance}</details>`:
  `<div ${attrs}><div class="rankrow-line">${row}</div>${balance}</div>`;
}
export function playerRanking(l,source,tab,user,esc,fmt,competition=null){
 if(!['points','credits'].includes(tab))tab='points';
 const fantasy=source==='fantacalcio',group=fantasyGroup(l,competition)||{members:[],bookmakerCompetitions:0},book=!fantasy||group.bookmakerCompetitions>0;
 const totals=m=>fantasy?group.members.find(t=>t.uid===m.uid)||{points:0,credits:0,committed:0}:{points:m.points||0,credits:m.credits||0,committed:m.committedCredits||0};
 const metric=m=>totals(m)[book?tab:'points']||0,members=[...l.members].sort((a,b)=>metric(b)-metric(a)||String(a.username||a.name).localeCompare(String(b.username||b.name),'it'));
 const modes=book?'<div class="classification-tabs ranking-metric" data-os-header role="group" aria-label="Ordina classifica">'+[['points','Punti'],['credits','Crediti']].map(([id,label])=>'<button type="button" data-ranking-metric="'+id+'" aria-pressed="'+(id===tab)+'">'+label+'</button>').join('')+'</div>':'';
 const rows=members.map(m=>{
  const t=totals(m),isMe=m.uid===user.id,credits=tab==='credits'&&book;
  const balance=`<p class="rank-balance">${fmt(t.credits)} disponibili · ${fmt(t.committed)} impegnati</p>`;
  return rankingRow({uid:m.uid,name:m.name,rank:1+members.filter(x=>metric(x)>metric(m)).length,value:metric(m),
   unit:credits?'cr':'pt',isMe,balance:fantasy||credits&&t.committed?balance:'',expandable:fantasy},esc,fmt);
 }).join('');
 return '<section class="round-heading"><div><div class="eyebrow">'+(fantasy?'IL FANTA DEL TUO BAR':'LE SCHEDINE DEL BAR')+'</div><h1>'+esc(fantasy?group.leagueName||'Fantacalcio':'Classifica del Bar')+'</h1><p>'+esc(fantasy?'Punti e crediti delle schedine su questa fantalega.':'Punti e crediti delle schedine del campionato.')+'</p></div></section>'+modes+'<div class="bar-rankings" data-os-content data-os-flow><div class="card ranking-rows">'+rows+'<p class="tiny muted">'+(fantasy?'Portafoglio dedicato a questa fantalega. Le altre leghe e il campionato hanno saldi e classifiche separati.':'Portafoglio del campionato, separato dai saldi delle fantaleghe.')+'</p><p class="tiny muted">A pari merito la posizione è condivisa.</p></div></div>';
}
export function fantasyTableView(table, esc, fmt) {
  if (!table)
    return '<div class="notice">La classifica sarà disponibile dopo l’importazione del calendario.</div>';
  return `<section class="round-heading"><div><div class="eyebrow">CLASSIFICA DELLA FANTALEGA</div><h1>${esc(table.leagueName)}</h1><p>${esc(table.competitionName)}${table.season ? " · " + table.season + "/" + String(table.season + 1).slice(-2) : ""}</p></div></section><details class="tiny"><summary>Come si calcola la classifica</summary><p>Vittoria 3 punti, pareggio 1, sconfitta 0. Eventuali penalizzazioni e regole speciali non sono incluse.</p></details><div class="card fantasy-standing-card"><div class="fantasy-standing-scroll"><table class="rule-table fantasy-standing"><thead><tr><th>#</th><th>Fantasquadra</th><th>Pt</th><th>G</th><th>V</th><th>N</th><th>P</th><th>GF</th><th>GS</th><th>DR</th><th>Fantapunti</th></tr></thead><tbody>${table.rows.map((t) => "<tr><td>" + t.position + "</td><td><strong>" + esc(t.name) + '</strong></td><td class="green"><strong>' + fmt(t.points) + "</strong></td><td>" + t.played + "</td><td>" + t.won + "</td><td>" + t.drawn + "</td><td>" + t.lost + "</td><td>" + t.goalsFor + "</td><td>" + t.goalsAgainst + "</td><td>" + t.goalDifference + "</td><td>" + (t.fantasyAppearances ? fmt(t.fantasyPoints) : "—") + "</td></tr>").join("")}</tbody></table></div><p class="tiny muted">${table.played} incontri con risultato calcolato${table.updatedAt ? " · dati aggiornati al " + new Date(table.updatedAt).toLocaleString("it-IT") : ""}.</p></div>`;
}
