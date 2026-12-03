import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {defaultSlipRound,selectableSlipRounds,selectablePublicSlipRounds} from '../public/src/slip-state.mjs';
import {createFantaSlips} from '../public/src/fanta/schedine.mjs';
import {communityView,createVerdictCard,verdictHonours,verdictView} from '../public/src/community.mjs';
import {verdictHonoursList,verdictHonourHistory} from '../public/src/verdict-sheets.mjs';
import {barSlipsView} from '../public/src/bar-slips.mjs';
import {verdictStandings,trackVerdictMovement} from '../public/src/verdict-standings.mjs';
const now=Date.parse('2026-11-03T14:00Z'),odds={1:2,X:3,2:4};
const round=(number,extra={})=>({id:'r'+number,title:'Giornata '+number,number,kickoff:'2026-11-06T19:45Z',matches:[{id:'m'+number,home:'Casa',away:'Ospiti',odds,status:'NS'}],...extra});
const past=round(10,{settled:true,closed:true,kickoff:'2026-11-01T14:00Z',matches:[{id:'m10',home:'Casa',away:'Ospiti',odds,status:'FT',score:[2,0]}]}),open=round(11);
const source=fs.readFileSync(new URL('../public/src/app.mjs',import.meta.url),'utf8');
test('two normal choices, all older results and only one open future; hidden future deep links cannot insert a new option',()=>{
 const old=round(9,{...past,id:'r9',number:9}),unpriced=round(12,{matches:[{id:'m12',status:'NS'}]}),later=round(13);
 assert.deepEqual(selectableSlipRounds([open,past],now).map(r=>r.id),['r10','r11']);
 const rounds=[later,unpriced,old,past,open];
 assert.deepEqual(selectableSlipRounds(rounds,now).map(r=>r.id),['r9','r10','r11']);
 assert.deepEqual(selectablePublicSlipRounds(rounds,now),selectableSlipRounds(rounds,now));
 assert.equal(defaultSlipRound(rounds,now).id,'r11');
 assert.equal(defaultSlipRound([past,unpriced],now).id,'r10');
});
test('future closed or incorrectly settled placeholders never leak after the active day, in any slip selector',()=>{
 const later=[13,14,15,16,17].map(n=>round(n,{closed:true,settled:true,kickoff:'2026-10-01T12:00Z'}));
 const twelfth=round(12,{kickoff:'2026-11-13T19:45Z'}),rounds=[...later,twelfth,open,past];
 for(const select of [selectableSlipRounds,selectablePublicSlipRounds]){
  assert.deepEqual(select(rounds,now).map(r=>r.number),[10,11]);
  assert.deepEqual(select(rounds,Date.parse(open.kickoff)).map(r=>r.number),[10,11,12]);
 }
 assert.equal(defaultSlipRound(rounds,now).number,11);
 assert.equal(defaultSlipRound(rounds,Date.parse(open.kickoff)).number,12);
 const unavailable=round(12,{kickoff:'2026-11-13T19:45Z',matches:[]});
 assert.deepEqual(selectableSlipRounds([past,{...open,closed:true},unavailable,round(13,{kickoff:'2026-11-20T19:45Z'})],Date.parse(open.kickoff)).map(r=>r.number),[10,11]);
});
test('entering Verdetto clears the personal round selection and repeated taps keep the selected archive',()=>{
 let rendered=0,persisted=0,hydrated=0,scrolled=0;
 const ctx={chatOpen:false,page:'schedina',selectedRoundId:'r11',verdictFlipped:true,sourceScope:'seriea',
  L:()=>({id:'l'}),writeAppRoute:()=>{},persistDraft:()=>persisted++,hydrateDraft:()=>hydrated++,render:()=>rendered++,window:{scrollTo:()=>scrolled++}};
 vm.createContext(ctx);
 vm.runInContext(source.slice(source.indexOf('const inBarRounds='),source.indexOf('function availableRounds()')),ctx);
 vm.runInContext(source.slice(source.indexOf('function navigatePage('),source.indexOf('\nfunction nativeSlipServices')),ctx);
 vm.runInContext("navigatePage('verdetto')",ctx);
 assert.equal(ctx.selectedRoundId,null);assert.equal(ctx.verdictFlipped,false);assert.equal(rendered,1);assert.equal(hydrated,1);
 const counts=[rendered,persisted,hydrated,scrolled];ctx.selectedRoundId='r10';
 vm.runInContext("navigatePage('verdetto')",ctx);
 assert.equal(ctx.selectedRoundId,'r10');assert.deepEqual([rendered,persisted,hydrated,scrolled],counts);
});
test('Verdetto defaults to the latest started day while the personal ticket defaults to the open one',()=>{
 const ctx={page:'verdetto',selectedRoundId:null,availableRounds:()=>[past,open],L:()=>({rounds:[past,open]}),
  state:{},slipCreditReserve:()=>0,defaultSlipRound:rounds=>defaultSlipRound(rounds,now)};
 vm.createContext(ctx);
 vm.runInContext(source.slice(source.indexOf('const lastVerdictRound='),source.indexOf('function availableRounds()')),ctx);
 vm.runInContext(source.slice(source.indexOf('function R()'),source.indexOf('function me()')),ctx);
 assert.equal(ctx.R().id,'r10');
 assert.equal(vm.runInContext('barVerdictLabel()',ctx),'Verdetto');
 ctx.availableRounds=()=>[{...past,settled:false},open];
 assert.equal(vm.runInContext('barVerdictLabel()',ctx),'Verdetto parziale');
 ctx.page='schedina';
 assert.equal(ctx.R().id,'r11');
});
test('Fanta subsections preserve old selection, re-entry resets to open and unknown future routes are ignored',()=>{
 const previous={location:globalThis.location,history:globalThis.history};globalThis.location={hash:'',pathname:'/',search:''};globalThis.history={pushState:(_,__,hash)=>{globalThis.location.hash=hash.slice(hash.indexOf('#'));}};
 try{
  const rounds=[past,open,round(12,{matches:[]})].map(r=>({...r,source:'fantacalcio',competitionKey:'comp',nativeFanta:{leagueId:'native',competitionId:'comp'}}));
  const league={id:'bar',nativeFantaLink:{leagueId:'native'},members:[{uid:'u',credits:500}],rounds},context={leagueId:'native',competitionId:'comp'},storage={getItem:()=>null,setItem:()=>{}};
  const slips=createFantaSlips({services:{snapshot:()=>({user:{id:'u'},leagues:[league]})},redraw:()=>{},storage,now:()=>now});
  assert.equal(slips.context(context).round.id,'r11');
  globalThis.location.hash='#/fanta/schedine?lega=native&giornata=r10';
  const root=parseHTML('<html><body>'+slips.render(context)+'</body></html>').document;slips.bind(root,context);root.querySelector('[data-fanta-slip-sub="league"]').onclick();assert.equal(slips.context(context).round.id,'r10');
  globalThis.location.hash='#/fanta/schedine?lega=native';slips.enter();assert.equal(slips.context(context).round.id,'r11');
  globalThis.location.hash='#/fanta/schedine?lega=native&giornata=r12';assert.equal(slips.context(context).round.id,'r11');
 }finally{globalThis.location=previous.location;globalThis.history=previous.history;}
});
test('verdict and postcard read the chosen historical round instead of the latest winner',()=>{
 const league={name:'Bar',members:[{uid:'u',name:'Vecchio campione'},{uid:'v',name:'Nuovo campione'}],rounds:[{...past,publicSlips:[{uid:'u',picks:{m10:'1'},stake:10,prize:20}]}],community:{seriea:{recap:{round:'r11',winners:['v'],points:9},history:[{id:'r10',players:[{uid:'u',points:1,wrong:0,correct:1,total:1,picks:{m10:'1'},stake:10}]}],honours:[]}}};
 const html=communityView(league,'seriea',String,String,null,past),view=parseHTML(html).document;
 assert.match(html,/Giornata 10/);assert.equal(view.querySelector('.verdict-award-value').textContent,'1 punto');
 const card=createVerdictCard(league,'seriea',null,null,'r10');assert.match(card,/Vecchio campione/);assert.match(card,/2 – 0/);assert.doesNotMatch(card,/Nuovo campione/);
});

test('daily Bar ranking uses only the chosen round results, with shared positions and the Bar round selector',()=>{
 const members=[{uid:'a',name:'Anna',points:1},{uid:'b',name:'Bruno',points:300},{uid:'c',name:'Carla'},{uid:'d',name:'Dario'},{uid:'e',name:'Elisa'}];
 const players=[{uid:'b',points:4.5},{uid:'d',points:-1},{uid:'a',points:4.5},{uid:'c',points:0}];
 const archived={id:past.id,players};
 const league={members,community:{seriea:{history:[archived,{id:open.id,players:[{uid:'e',points:99}]}]}}};
 const fmt=Intl.NumberFormat('it-IT').format;
 const options={league,source:'seriea',round:past,rounds:[past,open],flipped:false,userId:'b',esc:String,fmt};
 const view=o=>parseHTML(verdictView({...options,...o})).document;
 const rank=view();
 assert.deepEqual([...rank.querySelectorAll('.verdict-standing-line')].map(row=>['.verdict-position','.verdict-standing-name','.verdict-standing-score>b'].map(selector=>row.querySelector(selector).textContent)),[
  ['1','Anna','4,5 pt'],['1','Bruno TU','4,5 pt'],['3','Carla','0 pt'],['4','Dario','-1 pt']
 ]);
 assert.equal(rank.querySelector('.verdict-standing.is-me').dataset.rankingUser,'b');
 const other=parseHTML(barSlipsView({l:league,r:past,uid:'b',fmt,rounds:options.rounds,sourceOf:()=> 'seriea'})).document;
 assert.equal(rank.querySelector('.bar-head').outerHTML,other.querySelector('.bar-head').outerHTML);
 assert.equal(rank.querySelector('.pitch-flip-front').hasAttribute('inert'),false);
 assert.ok(rank.querySelector('.pitch-flip-back[inert] .verdict-awards'));
 assert.equal(rank.querySelectorAll('.pitch-flip-button').length,1);
 assert.equal(rank.querySelector('.pitch-flip-button span').textContent,'Riepilogo');
 const recap=view({flipped:true});
 assert.ok(recap.querySelector('.pitch-flip-front[inert] .verdict-ranking'));
 assert.ok(recap.querySelector('.pitch-flip-back:not([inert]) [data-open-verdict-honours]'));
 assert.equal(recap.querySelector('.pitch-flip-button span').textContent,'Classifica');
 assert.equal(view({round:{...open,publicSlips:players}}).querySelector('.verdict-standing'),null);
 const fallback=view({league:{members},round:{...past,publicSlips:[{uid:'a',points:7,pointsSettled:false},{uid:'b',points:0,pointsSettled:true}]}});
 assert.deepEqual([...fallback.querySelectorAll('.verdict-standing')].map(row=>row.dataset.rankingUser),['b']);
});

test('partial verdict uses accepted odds, skips voided picks, preserves changes on clock ticks and recovers final overtakes',()=>{
 const matches=[
  {id:'early',home:'Casa',away:'Ospiti',kickoff:'2026-11-06T17:00Z',status:'FT',score:[2,0],odds},
  {id:'late',home:'Blu',away:'Rossi',kickoff:'2026-11-06T19:45Z',status:'LIVE',liveScore:[0,1],odds},
  {id:'next',home:'Nord',away:'Sud',kickoff:'2026-11-07T18:00Z',status:'NS',odds},
 ];
 const a={uid:'a',picks:{early:'1',late:'1',next:'1'},acceptedOdds:{early:2.7},voidPicks:['next']};
 const b={uid:'b',picks:{early:'X',late:'2'},acceptedOdds:{late:4.8}};
 const members=[{uid:'a',name:'Anna'},{uid:'b',name:'Bruno'}];
 const current=round(11,{closed:true,pointScoring:'seriea-quota-v1',matches,publicSlips:[a,b]});
 const ranking=verdictStandings(null,current,members);
 assert.deepEqual(ranking.map(row=>[row.uid,row.rank,row.change,row.points]),[['b',1,1,4.8],['a',2,-1,2.7]]);
 assert.deepEqual(ranking[1].segments.map(({state,live,selected})=>[state,live,selected]),[
  ['yes',false,true],['no',true,true],['pending',false,false],
 ]);
 const initial=trackVerdictMovement(null,current.id,ranking);
 const flipped=verdictStandings(null,{...current,matches:[matches[0],{...matches[1],liveScore:[2,1]},matches[2]]},members);
 const moved=trackVerdictMovement(initial,current.id,flipped);
 assert.deepEqual([...moved.changes],[['a',1],['b',-1]]);
 assert.strictEqual(trackVerdictMovement(moved,current.id,flipped),moved);
 const finished={...current,settled:true,matches:[matches[0],{...matches[1],status:'FT',score:[0,1]}],publicSlips:[
  {...a,points:2.7,pointsSettled:true},{...b,points:4.8,pointsSettled:true}
 ]};
 const rendered=parseHTML(verdictView({league:{members},source:'seriea',round:finished,rounds:[finished],userId:'a',esc:String,fmt:String})).document;
 assert.equal(rendered.querySelector('.verdict-stage').textContent,'Sorpassi finali');
 assert.equal(rendered.querySelector('[data-verdict-slip="b"] .verdict-move').textContent,'↑1');
 assert.equal(rendered.querySelector('[data-verdict-slip="a"] .bar-home-segments').getAttribute('aria-label'),'1 pronostico corretto su 2');
});

test('verdict shows tied last places and counts them in the Bar honours with distinct arrows',()=>{
 const players=(...points)=>points.map((value,i)=>({uid:['a','b','c'][i],points:value,correct:8,total:10,wrong:2,picks:{m10:'1'}}));
 const day10=players(2,2,8);
 Object.assign(day10[0],{correct:9,wrong:1});
 const archived=[{id:'older',title:'Giornata 9',kickoff:'2026-10-25T14:00Z',players:players(0,8,7)},
  {id:past.id,title:past.title,kickoff:past.kickoff,players:day10},
  {id:'all-tied',players:players(1,1,1)},{id:'single',players:players(0)}];
 const recent={...past,id:'recent',title:'Giornata 11',kickoff:'2026-11-06T14:00Z',publicSlips:players(9,1,6).map(p=>({...p,pointsSettled:true}))};
 const league={members:[{uid:'a',name:'Anna'},{uid:'b',name:'Bruno'},{uid:'c',name:'Carla'},{uid:'d',name:'Diego'}],
  rounds:[past,recent],community:{seriea:{history:archived,honours:[{uid:'a',almost:1},{uid:'b'},{uid:'c'}]}}};
 const page=round=>parseHTML(communityView(league,'seriea',String,String,null,round)).document;
 const historical=page(past);
 assert.match(historical.querySelector('.verdict-worst').textContent,/Peggiori di giornata\s+Anna · Bruno\s*2 punti/);
 assert.equal(page(recent).querySelector('.verdict-worst strong').textContent,'Bruno');
 const entries=verdictHonours(league,'seriea');
 const honours=[...parseHTML(verdictHonoursList(entries)).document.querySelectorAll('.verdict-honour')];
 assert.match(honours[0].querySelector('button.honour-worst').textContent,/↓ 2 volte peggiore/);
 assert.match(honours[0].querySelector('button.honour-almost').textContent,/↑ 1 volta quasi/);
 assert.match(honours[1].querySelector('button.honour-worst').textContent,/↓ 2 volte peggiore/);
 for(const entry of honours.slice(2)){
  assert.equal(entry.querySelector('button'),null);
  assert.deepEqual([...entry.querySelectorAll('.honour-zero')].map(e=>e.textContent),['0 volte quasi','0 volte peggiore']);
 }
 const [anna,bruno]=entries;
 assert.deepEqual(anna.almost,[{title:'Giornata 10',correct:9,total:10,points:2}]);
 assert.deepEqual(anna.worst.map(r=>r.title),['Giornata 10','Giornata 9']);
 const history=parseHTML(verdictHonourHistory(bruno,'worst')).document;
 assert.deepEqual([...history.querySelectorAll('tbody tr')].map(row=>[...row.children].map(cell=>cell.textContent)),
  [['Giornata 11','1/1','1'],['Giornata 10','8/10','2']]);
 const tied=page({...past,id:'all-tied'});
 assert.equal(tied.querySelector('.verdict-worst'),null);
});
test('Bar verdict honours the best positive net return independently of the points winner',()=>{
 const members=[{uid:'p',name:'Punti'},{uid:'g',name:'Guadagno & C.'},{uid:'r',name:'Ritorno'},{uid:'t',name:'Pari'}];
 const slips=[
  {uid:'p',points:13.76,stake:10,prize:0},
  {uid:'g',points:2.69,stake:100,prize:180.88},
  {uid:'r',points:5,stake:150,prize:225},
 ].map(s=>({...s,picks:{},pointsSettled:true,creditsSettled:true}));
 const fmt=new Intl.NumberFormat('it-IT',{maximumFractionDigits:2}).format;
 const esc=s=>String(s).replace(/&/g,'&amp;');
 const render=(r,data)=>parseHTML(communityView({members,rounds:[r],community:{seriea:data}},'seriea',esc,fmt,null,r)).document;
 const final={...past,publicSlips:slips};
 const archive={history:[{id:past.id,players:slips}],recap:{round:'r11',winners:['r'],points:15}};
 const view=render(final,archive);
 const points=view.querySelector('[data-verdict-award="points"]'),credits=view.querySelector('[data-verdict-award="credits"]');
 assert.equal(points.querySelector('h3').textContent,'Vincitore ai punti');
 assert.equal(credits.querySelector('h3').textContent,'Vincitore ai crediti');
 assert.equal(points.querySelector('.verdict-award-names').textContent,'Punti');
 assert.equal(credits.querySelector('.verdict-award-names').textContent,'Guadagno & C.');
 assert.equal(credits.querySelector('.verdict-award-value').textContent,'+80,88 cr netti');
 assert.match(credits.querySelector('.verdict-award-note').textContent,/Lo stratega di Wall Street/);
 assert.deepEqual([...view.querySelectorAll('[data-verdict-card]')].map(button=>button.dataset.verdictCard),['points','credits']);
 const postcard=parseHTML(createVerdictCard({members,rounds:[final],community:{seriea:archive}},'seriea',null,null,past.id,{category:'credits'})).document;
 assert.equal(postcard.querySelector('.postcard-name').textContent,'Guadagno & C.');
 assert.doesNotMatch(postcard.querySelector('.postcard-copy').textContent,/Guadagno/);
 assert.match(postcard.querySelector('.postcard-score').textContent,/\+80,88 cr netti/);
 const tied={...final,publicSlips:[...slips,{...slips[1],uid:'t',stake:14.12,prize:95}]};
 assert.equal(render(tied).querySelector('[data-verdict-award="credits"] h3').textContent,'Vincitori ai crediti');
 assert.equal(render(tied).querySelector('[data-verdict-award="credits"] .verdict-award-names').textContent,'Guadagno & C. · Pari');
 const refunds=slips.map(s=>({...s,prize:s.stake}));
 assert.equal(render({...final,publicSlips:refunds}).querySelector('[data-verdict-award="credits"]'),null);
 assert.equal(render({...final,settled:false}).querySelector('[data-verdict-award="credits"]'),null);
});
