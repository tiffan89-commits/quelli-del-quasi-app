import test from 'node:test';import assert from 'node:assert/strict';
import {createDemoFantaApi} from '../public/src/fanta/demo-api.mjs';
import {getDemoSession,resetDemoSession} from '../public/src/demo-session.mjs';
import {createBarDemo} from '../public/src/bar-demo.mjs';
import {standardLineup} from '../public/src/fanta/dati-finti-squadra.mjs';
import {renderFantasyLineup} from '../public/src/lineup-pitch.mjs';
import {requestChatConsent,enableLeagueNotifications} from '../public/src/notifications.mjs';
const picks=r=>Object.fromEntries(r.matches.map(m=>[m.id,'1']));
test('demo session links both apps and two isolated league wallets without duplicated rounds',async()=>{
 resetDemoSession();const s=getDemoSession();await s.ready;assert.equal(s.bar.state.leagues.length,2);
 for(const l of s.bar.state.leagues){assert.equal(l.members.length,8);assert.equal(l.rounds.length,7);assert.equal(new Set(l.rounds.map(r=>r.id)).size,7);assert.equal(l.rounds.filter(r=>r.source==='fantacalcio').length,3);const h=await s.fanta.home(l.nativeFantaLink.leagueId);assert.equal(l.rounds.find(r=>r.source==='fantacalcio'&&r.number===11).kickoff,h.round.firstKickoff);}
 const [a,b]=s.bar.state.leagues,r=a.rounds.find(r=>r.source==='fantacalcio'&&r.number===11);await s.slips.save({league:a.id,round:r.id,picks:picks(r),stake:10,baseSavedAt:null});assert.equal(a.members[0].fantasyWallets['lega-quasi'].credits,490);assert.equal(b.members[0].fantasyWallets['fanta-ufficio'].credits,500);assert.equal(a.members[0].credits,500);assert.equal((await s.bar.api('state')).leagues[0].rounds.find(x=>x.id===r.id).slip.stake,10);
 const before=s.bar.state.user.id;resetDemoSession();const fresh=getDemoSession();await fresh.ready;assert.notEqual(fresh.bar.state.user.id,before);assert.equal(fresh.slips.snapshot().leagues[0].members[0].fantasyWallets['lega-quasi'].credits,500);
});
test('demo slip rejects incomplete, overdrawn, foreign and stale saves without debiting twice',async()=>{
 const b=createBarDemo(),l=b.state.leagues[0],r=l.rounds[0];for(const payload of [{picks:{},stake:10},{picks:picks(r),stake:501},{picks:{...picks(r),[r.matches[0].id]:'illegal'},stake:10}])await assert.rejects(()=>b.api('slip',{league:l.id,round:r.id,...payload}));assert.equal(l.members[0].credits,500);
 const payload={league:l.id,round:r.id,picks:picks(r),stake:10,baseSavedAt:null},receipt=await b.api('slip',payload);assert.equal(receipt.receipt.member.credits,490);await assert.rejects(()=>b.api('slip',payload),e=>e.status===409);assert.equal(l.members[0].credits,490);await b.api('slip',{...payload,stake:15,baseSavedAt:r.slip.savedAt});assert.equal(l.members[0].credits,485);
});
test('demo lineup has real role/ownership validation and is scoped to league and API instance',async()=>{
 const a=createDemoFantaApi({delay:0}),b=createDemoFantaApi({delay:0}),lineup=standardLineup('sambuca');await assert.rejects(a.saveLineup('lega-quasi',11,{...lineup,bench:[lineup.starters[0]]}));await assert.rejects(a.saveLineup('lega-quasi',11,{...lineup,starters:[...lineup.starters.slice(0,10),'foreign']}));
 await a.saveLineup('lega-quasi',11,lineup);assert.equal((await a.home('lega-quasi')).lineup.status,'saved');assert.equal((await a.home('fanta-ufficio')).lineup.status,'missing');assert.equal((await b.home('lega-quasi')).lineup.status,'missing');assert.equal((await a.matchup('lega-quasi',11,'11-sambuca-realgin')).home.starters.length,11);await a.setScenario('in-corso');await assert.rejects(a.saveLineup('lega-quasi',11,lineup),/chiusa/);
});
test('repair auction releases, refunds and undo stay coherent with squads, rooms and sessions',async()=>{
 const a=createDemoFantaApi({delay:0}),b=createDemoFantaApi({delay:0});const team=await a.team('lega-quasi'),p=team.roster[0],before=await a.auction('lega-quasi');assert.equal(before.phase,'releases');assert.equal(team.roster.length,25);assert.equal(before.myRoster.length,25);
 await a.auctionTable('lega-quasi',p.id);assert.equal((await a.auction('lega-quasi')).table.ownerTeam.id,'sambuca');const r=await a.auctionRelease('lega-quasi',p.id,1);assert.equal(r.myRoster.length,24);assert.equal(r.teams.find(t=>t.team.id==='sambuca').credits,before.teams.find(t=>t.team.id==='sambuca').credits+1);assert.equal((await a.team('lega-quasi')).roster.length,24);assert.equal((await a.team('fanta-ufficio')).roster.length,25);assert.equal((await b.team('lega-quasi')).roster.length,25);
 await a.auctionReleaseUndo('lega-quasi',p.id);assert.equal((await a.team('lega-quasi')).roster.length,25);await a.auctionReleasesDone('lega-quasi');await assert.rejects(a.auctionRelease('lega-quasi',p.id,1),/chiusi/);await assert.rejects(a.auctionClose('fanta-ufficio'),/presidente|admin/);
 await a.auctionClose('lega-quasi');assert.equal((await a.auctionStartNow('lega-quasi')).status,'running');
});
test('demo logo, settings, member controls and chat persist locally with nonce deduplication',async()=>{
 const a=createDemoFantaApi({delay:0}),b=createDemoFantaApi({delay:0});await a.saveLogo('lega-quasi',{type:'design',design:{shape:'shield',text:'DEMO'}});assert.equal((await a.team('lega-quasi')).team.branding.type,'design');assert.deepEqual((await a.team('fanta-ufficio')).team.branding,{});assert.deepEqual((await b.team('lega-quasi')).team.branding,{});
 const d=createBarDemo({admin:true}),l=d.state.leagues[0];await d.api('profile-avatar',{avatar:{hair:'long'}});assert.equal((await d.api('state')).user.avatar.hair,'long');await d.api('member-remove',{league:l.id,uid:'demo-other'});assert.equal(l.members[1].removed,true);await d.api('member-restore',{league:l.id,uid:'demo-other'});assert.equal(l.members[1].removed,false);
 const input={league:l.id,text:'Prova senza notifiche reali',nonce:'same'},first=await d.api('chat-send',input),second=await d.api('chat-send',input);assert.equal(first.message.id,second.message.id);assert.equal((await d.api('chat-messages?league='+l.id)).messages.length,2);await d.api('chat-delete',{league:l.id,message:first.message.id});assert.equal((await d.api('chat-messages?league='+l.id)).messages.at(-1).deleted,true);
});
test('demo scenarios align live/final sheets and Bar snapshots; no remote service is called',async()=>{
 const prior=globalThis.fetch;let calls=0;globalThis.fetch=()=>{calls++;throw Error('No network in demo');};try{resetDemoSession();const s=getDemoSession();await s.ready;await s.fanta.setScenario('in-corso');const h=await s.fanta.home('lega-quasi');assert.equal(h.round.state,'in-corso');assert.equal(h.round.matchesDone,4);const r=s.bar.state.leagues[0].rounds.find(r=>r.source==='fantacalcio'&&r.number===11);assert.equal(r.matches[0].status,'LIVE');assert.ok(renderFantasyLineup(r.matches[0].details).includes('Voti e bonus'));const sheet=await s.fanta.matchup('lega-quasi',11,r.matches[0].matchupId);for(const p of [...sheet.home.starters,...sheet.home.bench].filter(p=>p.vote!==null)){assert.ok(!p.why?.includes('AI'));assert.equal(p.ai,null);}
 await s.fanta.setScenario('calcolata');assert.equal((await s.fanta.home('lega-quasi')).round.matchesDone,10);assert.equal(r.matches[0].status,'FT');assert.equal(r.matches[0].details.complete,true);assert.equal(requestChatConsent({user:s.bar.state.user,league:s.bar.state.leagues[0]}),null);await assert.rejects(enableLeagueNotifications({user:s.bar.state.user}),/simulate/);assert.equal(calls,0);
 }finally{globalThis.fetch=prior;}
});
import {parseHTML} from 'linkedom';import {mountFanta} from '../public/src/fanta/app.mjs';import {renderHome} from '../public/src/fanta/home.mjs';
test('Studio Live paints the pitch from a single request and uses the same path when changing round',async()=>{
 const api=createDemoFantaApi({delay:0});await api.setScenario('in-corso');
 const league='lega-quasi',leagues=await api.leagues(),home=await api.home(league),number=home.round.number;
 const current=await api.round(league,number),mine=current.matchups.find(m=>m.isMine);
 home.match.id=mine.id;home.nextLineup=null;home.lastResult=null;
 for(const side of ['home','away'])home.match.live[side].withVote=mine[side].withVote??0;
 const {document,window}=parseHTML('<html><body><div id="app"></div><div id="v2-sheet-root" hidden></div></body></html>');
 const globals={document,window,navigator:{onLine:true},localStorage:{getItem:()=>null,setItem(){}},scrollTo(){},setInterval(){return 1;},clearInterval(){}};
 const previous=Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]);
 for(const [k,value]of Object.entries(globals))Object.defineProperty(globalThis,k,{value,configurable:true});
 const root=document.getElementById('app'),click=el=>el.dispatchEvent(new window.Event('click',{bubbles:true}));
 const requests=[];let app;
 const waitFor=async predicate=>{for(let i=0;i<80&&!predicate();i++)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(predicate());};
 try{
  app=mountFanta(root,{api:{...api,
   round:(...args)=>{requests.push(['round',args[1]]);return api.round(...args);},
   matchup:(...args)=>{requests.push(['matchup',args[1]]);return api.matchup(...args);},
   studio:async(id,n,requested)=>{
    requests.push(['studio',n]);const round=await api.round(id,n);
    const matchupId=requested||round.matchups.find(m=>m.isMine)?.id||round.matchups[0]?.id;
    return {round,matchup:matchupId?await api.matchup(id,n,matchupId):null};
   },
  },bootstrap:{me:{access:'demo'},leagues,home}});
  click(root.querySelector('[data-go="giornata"][data-round="'+number+'"]'));
  await waitFor(()=>root.querySelector('.fanta-live-studio .fanta-pitch'));
  assert.deepEqual(requests.filter(([,n])=>n===number),[['studio',number]]);
  const previousRound=number-1;
  requests.length=0;click(root.querySelector('.fanta-live-studio [data-round="'+previousRound+'"]'));
  await waitFor(()=>root.querySelector('.fanta-live-studio h1')?.textContent.includes(String(previousRound))&&root.querySelector('.fanta-live-studio .studio-live-lineup'));
  assert.deepEqual(requests.filter(([,n])=>n===previousRound),[['studio',previousRound]]);
 }finally{app?.destroy();for(const[k,d]of previous)if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}
});
test('calculated demo Oggi retains last result and opens the new round in the full-screen studio without changing tabs',async()=>{
 const api=createDemoFantaApi({delay:0});await api.setScenario('calcolata');const leagues=await api.leagues(),home=await api.home('lega-quasi'),team=await api.team('lega-quasi');assert.equal(team.round.number,12);assert.equal(team.round.locked,false);assert.equal(home.lastResult.round,11);assert.equal(home.nextLineup.round,12);const html=renderHome(home);assert.match(html,/Schiera la formazione/);assert.match(html,/data-round="11"/);assert.match(html,/Schiera la formazione · Giornata 12/);
 const {document,window}=parseHTML('<html><body><div id="app"></div><div id="v2-sheet-root" hidden></div></body></html>');const keys=['document','window','navigator','localStorage','scrollTo','setInterval','clearInterval'],previous=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));let app,teamCalls=0,release;const gate=new Promise(resolve=>{release=resolve;});
 Object.defineProperties(globalThis,{document:{value:document,configurable:true},window:{value:window,configurable:true},navigator:{value:{onLine:true},configurable:true},localStorage:{value:{getItem:()=>null,setItem(){}},configurable:true},scrollTo:{value:()=>{},configurable:true},setInterval:{value:()=>1,configurable:true},clearInterval:{value:()=>{},configurable:true}});
 const root=document.getElementById('app'),click=el=>el.dispatchEvent(new window.Event('click',{bubbles:true})),flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
 try{app=mountFanta(root,{api:{...api,team:async()=>{teamCalls++;await gate;return team;}},bootstrap:{me:{access:'demo'},leagues,home}});click(root.querySelector('[data-go="formazione"]'));assert.equal(root.querySelector('.bar-home-cta').disabled,true);click(root.querySelector('.bar-home-cta'));assert.equal(teamCalls,1);release();await flush();assert.match(document.getElementById('v2-sheet-root').textContent,/Formazione · Giornata 12/);const homeTab=root.querySelector('nav [aria-current=page]');assert.equal(homeTab.getAttribute('aria-label'),'Oggi');assert.equal(homeTab.querySelector('span'),null);assert.ok(document.querySelector('[role="dialog"][aria-label="Studio formazione"]'));click(document.querySelector('[data-studio=close]'));assert.equal(document.getElementById('v2-sheet-root').hidden,true);assert.match(root.querySelector('.bar-home-last').textContent,/Giornata 11/);assert.ok(root.querySelector('[data-go="giornata"][data-round="11"]'));
 }finally{app?.destroy();for(const[k,d]of previous)if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}
 await api.saveLineup('lega-quasi',12,standardLineup('sambuca'));assert.ok((await api.home('lega-quasi')).nextLineup.savedAt);assert.match(renderHome(await api.home('lega-quasi')),/Modifica formazione · Giornata 12/);await assert.rejects(api.saveLineup('lega-quasi',11,standardLineup('sambuca')),/chiusa/);
});
import {migrateStraightScoring,pointTerms} from '../lib/scoring.mjs';
test('straight-outcome policy applies only to future rounds and preserves accepted odds, historical scores and other markets',()=>{
 const now=Date.now(),rules={mode:'weighted',scoring:'difficulty-v1',wrong:-1,correct:1},terms={m:{pick:'1',correct:1,wrong:-1,source:'esito secco'},d:{pick:'1X',correct:.25,wrong:-1.5,probability:.75}},r={id:'future',league:'l',kickoff:new Date(now+864e5).toISOString(),rules,matches:[{id:'m',status:'NS'},{id:'d',status:'NS'}],slips:[{uid:'u',picks:{m:'1',d:'1X'},pointTerms:structuredClone(terms),acceptedOdds:{m:2,d:1.2},stake:10}]},past={...structuredClone(r),id:'past',kickoff:new Date(now-864e5).toISOString(),closed:true,settled:true,slips:[{...structuredClone(r.slips[0]),points:5,prize:0}]},pending={...structuredClone(r),id:'pending',kickoff:new Date(now-3600000).toISOString()},undated={...structuredClone(r),id:'undated',kickoff:null},s={leagues:[{id:'l',rules,scoringMigration:'difficulty-v1',members:[{uid:'u',points:7,credits:490}]}],rounds:[r,past,pending,undated],ledger:[{amount:-10}]},before=structuredClone(s);
 assert.equal(migrateStraightScoring(s,now),true);assert.equal(r.rules.scoring,'difficulty-v2');assert.equal(r.slips[0].pointTerms.m.wrong,-.5);assert.equal(r.slips[0].pointTerms.m.correct,1);assert.deepEqual(r.slips[0].pointTerms.d,terms.d);assert.deepEqual(r.slips[0].acceptedOdds,before.rounds[0].slips[0].acceptedOdds);assert.deepEqual(s.rounds.slice(1),before.rounds.slice(1));assert.deepEqual(s.leagues[0].members,before.leagues[0].members);assert.deepEqual(s.ledger,before.ledger);assert.equal(migrateStraightScoring(JSON.parse(JSON.stringify(s)),now+1),false);
 for(const p of ['1','X','2']){assert.equal(pointTerms({},p,r.rules).wrong,-.5);assert.equal(pointTerms({},p,rules).wrong,-1);}
 for(const p of ['1X','X2','12','Goal','No Goal','Under 2.5','Over 2.5'])assert.deepEqual(pointTerms({},p,r.rules),pointTerms({},p,rules));
});
