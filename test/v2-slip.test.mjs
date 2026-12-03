import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {totalOdds,renderSlipV2,bindSlipV2,patchSlipV2} from '../public/src/v2/slip-v2.mjs';
import {patchSlipResults} from '../public/src/slip-results.mjs';
import {QUOTA_SCORING} from '../public/scoring.mjs';
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const round=()=>({id:'r',kickoff:'2099-01-01T12:00:00Z',rules:{maxStake:20},matches:[1,2,3].map(id=>({id:String(id),home:'Casa '+id,away:'Ospite '+id,odds:{'1':2,'X':3,'2':4,'X2':1.5},status:'NS'}))});
const view=r=>renderSlipV2({round:r,picks:{'1':'1'},esc,fmt:String,date:String});
test('Bar ticket uses accepted odds for maximum points and updates potential credits with the stake',()=>{
 const r={...round(),eventBetting:true,season:2026,number:12};
 r.slip={picks:{1:'1'},acceptedOdds:{1:1.35},stake:10};
 const render=(stake,picks={1:'1',2:'X'})=>parseHTML(renderSlipV2({round:r,barTicket:true,picks,stake,esc,fmt:String,date:String})).document;
 assert.match(render(10).querySelector('.ticket-totals').textContent,/Punti max 4\.35\s*Vinci 40\.5 cr/);
 assert.match(render(25).querySelector('.ticket-totals').textContent,/Punti max 4\.35\s*Vinci 101\.25 cr/);
 delete r.matches[1].odds.X;
 assert.match(render(25).querySelector('.ticket-summary').textContent,/Punti max —\s*Vinci — cr\s*In attesa di quote/);
});
test('the Bar ticket stays editable per fixture after kickoff, including outcomes awaiting a quote',()=>{
 const r={...round(),eventBetting:true,closed:true,deadline:'2000-01-01T00:00:00Z'};
 r.matches.forEach(match=>{match.kickoff=r.kickoff;});
 r.matches[0]={...r.matches[0],status:'LIVE',liveScore:[1,0]};
 r.matches[1]={...r.matches[1],odds:{}};
 const html=renderSlipV2({round:r,barTicket:true,picks:{'2':'X'},esc,fmt:String,date:String});
 const {document}=parseHTML(html);
 assert.equal(document.querySelector('[data-pick="1"][data-value="1"]').disabled,true);
 const choice=document.querySelector('[data-pick="2"][data-value="X"]');
 assert.equal(choice.disabled,false);
 assert.equal(choice.getAttribute('aria-pressed'),'true');
 assert.match(choice.textContent,/—/);
 assert.equal(document.querySelector('#save-slip').disabled,false);
});
test('passo 9: quota totale assente o prodotto di tre scelte',()=>{
 const r=round();assert.equal(totalOdds(r,{}),null);assert.equal(totalOdds(r,{'1':'1','2':'X','3':'2'}),24);
});
test('passo 9: ogni gara espone gli agganci per aggiornare solo il risultato',()=>{
 const r=round(),{document}=parseHTML('<html><body>'+view(r)+'</body></html>');
 assert.equal(document.querySelectorAll('[data-match-card]').length,3);
 assert.equal(document.querySelectorAll('[data-inline-result]').length,3);
 const row=document.querySelector('[data-match-card="1"]'),choice=row.querySelector('[data-pick]');
 r.matches[0].status='LIVE';r.matches[0].liveScore=[1,0];r.matches[0].clock="25'";
 patchSlipResults(document,r,{'1':'1'},true);
 assert.equal(document.querySelector('[data-match-card="1"]'),row);
 assert.equal(row.querySelector('[data-pick]'),choice);
 assert.match(row.querySelector('[data-inline-result]').textContent,/LIVE.*1 – 0/);
 assert.ok(choice.classList.contains('pick-winning'));
});
test('Bar final scores replace kickoff and mark both regular and extra selections',()=>{
 const r={...round(),closed:true,kickoff:'2026-11-08T14:00:00Z'},picks={1:'1',2:'X2'};
 for(const m of r.matches)m.kickoff=r.kickoff;
 Object.assign(r.matches[0],{status:'FT',score:[2,1]});
 Object.assign(r.matches[1],{status:'LIVE',liveScore:[1,0]});
 const {document}=parseHTML(renderSlipV2({round:r,barTicket:true,picks,esc,fmt:String,date:String}));
 const first=document.querySelector('[data-match-card="1"]'),second=document.querySelector('[data-match-card="2"]');
 assert.equal(first.querySelector('time').hidden,true);
 assert.equal(first.querySelector('[data-inline-result]').textContent,'2 – 1');
 assert.equal(first.querySelector('.inline-score').classList.contains('is-final'),true);
 assert.equal(second.querySelector('time').hidden,false);
 patchSlipResults(document,r,picks,true);
 assert.equal(first.querySelector('[data-value="1"].pick-winning .ticket-outcome').textContent,'✓');
 assert.equal(second.querySelector('.v2-more.pick-losing .ticket-outcome').textContent,'×');
 Object.assign(r.matches[1],{status:'FT',score:[1,1]});
 patchSlipResults(document,r,picks,true);
 assert.equal(second.querySelector('time').hidden,true);
 assert.equal(second.querySelector('[data-inline-result]').textContent,'1 – 1');
 assert.equal(second.querySelector('.v2-more.pick-winning .ticket-outcome').textContent,'✓');
 assert.equal(document.querySelector('[data-match-card="3"] time').hidden,false);
});
test('passo 9: mercati aggiuntivi e callback mantengono gli identificatori',()=>{
 const {document}=parseHTML('<html><body>'+renderSlipV2({round:round(),openMatch:'1',esc,fmt:String,date:String})+'</body></html>');
 const calls=[];bindSlipV2(document,{onPick:(...a)=>calls.push(['pick',...a]),onToggle:id=>calls.push(['toggle',id]),onStake:v=>calls.push(['stake',v]),onSave:()=>calls.push(['save'])});
 document.querySelector('[data-pick="1"][data-value="X2"]').click();
 document.querySelector('[data-v2-more="2"]').click();const slider=document.querySelector('#stake');slider.value='20';slider.oninput();
 document.querySelector('#save-slip').click();
 assert.deepEqual(calls,[['pick','1','X2'],['toggle','2'],['stake',20],['save']]);
});
const f=String;
test('passo 9: le gare restano apribili e i mercati si richiudono anche dopo la scelta',()=>{
 const r={matches:[{id:'m',home:'Casa',away:'Fuori',odds:{'1':2,'X2':1.5}}]};
 const closed=renderSlipV2({round:r,picks:{m:'X2'},openMatch:null,esc:f,fmt:f,date:f});
 assert.match(closed,/data-detail="m"/);assert.doesNotMatch(closed,/class="v2-odds-extra"/);
 const open=renderSlipV2({round:r,picks:{m:'X2'},openMatch:'m',esc:f,fmt:f,date:f});
 assert.match(open,/class="v2-odds-extra"/);
 const points=renderSlipV2({round:{...r,pointsOnly:true},openMatch:'m',esc:f,fmt:f,date:f});
 assert.doesNotMatch(points,/data-v2-more|data-value="X2"/);
 assert.match(points,/v2-odd-points/);
});

test('an unpriced preview allows local picks but blocks confirmation and removes repeated slip text',()=>{
 const r=round();delete r.matches[1].odds;
 const options={round:{...r,preview:true},picks:{1:'1',2:'1',3:'1'},esc,fmt:String,date:String};
 const {document}=parseHTML(renderSlipV2(options));
 assert.equal(document.querySelectorAll('[data-pick]:not([disabled])').length,9);
 assert.ok(document.querySelector('#save-slip').hasAttribute('disabled'));
 assert.match(document.querySelector('#save-slip').textContent,/Non ancora aperta/);
 assert.equal(document.querySelector('.ticket-pending').textContent,'Vinci — cr');
 assert.equal(document.querySelector('[data-pick="2"][data-value="1"]>span').textContent,'?');
 assert.match(document.querySelector('[data-os-footer]').textContent,/^\? = Quota in arrivo$/);
 assert.equal(document.querySelector('.slip-play-note').hidden,false);
 assert.equal(parseHTML(view(round())).document.querySelector('.slip-play-note').hidden,true);
 assert.doesNotMatch(document.body?.textContent||document.toString(),/una scelta per partita|Punti per gli esiti|Regolamento/);
 const standard=parseHTML(renderSlipV2({...options,round:r})).document;
 assert.equal(standard.querySelectorAll('[data-pick]:not([disabled])').length,0);
 assert.equal(standard.querySelector('#save-slip'),null);
});

test('standalone Bar ticket has one action row and keeps it when the live patch updates the odds',()=>{
 const r=round(),opts={round:r,picks:{1:'1',2:'1',3:'1'},stake:1,credits:500,esc,fmt:String,date:String};
 const {document}=parseHTML(renderSlipV2({...opts,barTicket:true,standalone:true}));
 assert.equal(document.querySelector('[data-ticket-count]'),null);
 assert.equal(document.querySelector('[data-bar-ticket-exit]').textContent,'Esci');
 assert.equal(document.querySelector('#save-slip').textContent,'Conferma');
 assert.equal(document.querySelector('#save-slip').hasAttribute('disabled'),false);
 r.slip={picks:opts.picks,stake:1};
 assert.equal(patchSlipV2(document,opts),true);
 assert.equal(document.querySelector('#save-slip').textContent,'Confermata ✓');
 assert.equal(document.querySelector('#save-slip').hasAttribute('disabled'),true);
 assert.equal(document.querySelectorAll('[data-bar-ticket-exit]').length,1);
 assert.ok(parseHTML(renderSlipV2({...opts,barTicket:true})).document.querySelector('[data-ticket-count]'));
});

test('priced slips show only odds and keep the accepted quote on a closed slip',()=>{
 const r=round();r.closed=true;r.rules.scoring=QUOTA_SCORING;
 r.slip={picks:{1:'1'},acceptedOdds:{1:1.35}};
 const {document}=parseHTML(view(r)),selected=document.querySelector('[data-pick="1"][data-value="1"]');
 assert.equal(selected.querySelector('[data-odd]').textContent,'Quota 1.35');
 assert.equal(document.querySelector('.v2-odd-points'),null);
 assert.match(selected.getAttribute('aria-label'),/Quota 1\.35$/);
 assert.doesNotMatch(view(round()),/v2-odd-points|punti se/);
});
