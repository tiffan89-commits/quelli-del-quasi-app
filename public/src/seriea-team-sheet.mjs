import {clubShirt} from './club-crest.mjs';
import {esc,pts} from './fanta/formato.mjs';
import {openSiteOverlay} from './site-overlay.mjs';

function goalCard(label, {home,away}) {
 return `<div class="serie-team-stat"><strong>${home+away}</strong> <b>${label}</b>
  <small>${home} in casa<br>${away} fuori casa</small></div>`;
}

function formCard(form) {
 const score = form?.score;
 if (!Number.isInteger(score) || score<0 || score>100)
  return '<div class="serie-team-stat serie-team-form"><strong>–</strong><b>Stato di forma</b></div>';
 const hue = score<=50 ? score*1.08 : 54+(score-50)*1.76;
 return `<div class="serie-team-stat serie-team-form" style="--form-color:hsl(${hue} 72% 67%)">
  <strong>${score}<span>%</span></strong><b>Stato di forma</b></div>`;
}

export function serieATeamDetails({totals,recent,form}) {
 const results = recent.map(match=>{
  const [outcome,label] = match.gf>match.gs ? ['win','Vittoria'] : match.gf<match.gs ? ['loss','Sconfitta'] : ['draw','Pareggio'];
  return `<li class="serie-team-result is-${outcome}">
   <span class="sr-only">${label}, ${match.home?'in casa':'in trasferta'}</span>
   <strong>${match.gf}–${match.gs}</strong> <small>(xG ${pts(match.xg,2)})</small>
   <span>vs ${esc(match.opponent)}</span></li>`;
 }).join('');
 return `<div class="serie-team-metrics">${goalCard('Gol fatti',totals.gf)}${goalCard('Gol subiti',totals.gs)}${formCard(form)}</div>
  <h3>Ultimi 5 risultati</h3>${results?`<ol class="serie-team-results">${results}</ol>`:'<p class="muted">Nessun risultato definitivo.</p>'}`;
}

export function openSerieATeamSheet(trigger,{name,rank,points},load) {
 const dialog = trigger.ownerDocument.createElement('dialog');
 dialog.className = 'live-player-dialog serie-team-sheet';
 dialog.setAttribute('aria-labelledby','serie-team-title');
 dialog.innerHTML = `<div class="live-player-dialog-body" data-overlay-scroll>
  <div class="v2-sheet-handle" data-sheet-grip aria-hidden="true"></div>
  <header class="live-player-heading serie-team-heading">${clubShirt(name)}
   <h2 id="serie-team-title">${esc(name)}</h2>
   <span class="serie-team-standing"><strong>${rank}°</strong><small>${points} pt</small></span>
   <button type="button" class="secondary match-nav-button" data-team-sheet-close aria-label="Chiudi dettaglio squadra" autofocus>×</button>
  </header>
  <div data-serie-team-content></div>
 </div>`;
 const close = openSiteOverlay(dialog,trigger), body = dialog.querySelector('[data-serie-team-content]');
 dialog.querySelector('[data-team-sheet-close]').onclick = close;
 const paint = async()=>{
  body.innerHTML = '<p class="muted" role="status">Caricamento statistiche…</p>';
  try {
   const data = await load(name);
   if (dialog.open) body.innerHTML = serieATeamDetails(data);
  } catch {
   if (!dialog.open) return;
   body.innerHTML = '<p role="status">Statistiche non disponibili.</p><button class="secondary" type="button">Riprova</button>';
   body.querySelector('button').onclick = paint;
  }
 };
 void paint();
}
