import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {estimateTeamForm,summarizeSerieATeam} from '../lib/seriea-team-form.mjs';
import {readSerieATeam,refreshSerieATeamForm,teamFormDay} from '../lib/operations/seriea-team-form.mjs';
import {serieATeamDetails} from '../public/src/seriea-team-sheet.mjs';
import {createApi} from '../netlify/functions/api.mjs';
import {sha} from '../lib/game.mjs';

const date = day => `2026-11-${String(day).padStart(2,'0')}T19:00:00Z`;
const fixture = (day,home,away,score) => ({id:'seriea:2026:'+day,home,away,status:'FT',score,kickoff:date(day),
 details:{statistics:[{side:'home',statistics:[{type:'expected_goals',value:'1.38'}]},
  {side:'away',statistics:[{type:'Expected Goals',value:'0.92'}]}]}});

test('team form uses only pre-kickoff match odds, falls back to xG and discounts current confirmed absences by roster value',()=>{
 const quoted = {...fixture(3,'Lazio','Como',[2,1]),homeXg:0,awayXg:0,
  frozen:Object.fromEntries(['1','X','2'].map((key,i)=>[key,{value:[2,4,8][i],provider:'API-FOOTBALL',acquiredAt:date(2)}]))};
 const prior = {...fixture(1,'Venezia','Lazio',[0,0]),homeXg:0,awayXg:0,frozen:quoted.frozen};
 const {totals,recent} = summarizeSerieATeam([prior,quoted],'Lazio',{includeExpected:true});
 assert.deepEqual(totals,{gf:{home:2,away:0},gs:{home:1,away:0}});
 assert.deepEqual(recent.map(m=>m.expected.source),['odds','xg']);
 assert.equal(recent[0].expected.points,2);
 assert.equal(recent[1].expected.points,1);
 const players = [
  {id:'a',value:10,status:{type:'injured',fixtureId:'af:12'}},
  {id:'b',value:20,status:{type:'suspended',fixtureId:'af:10'}},
  {id:'c',value:20,status:{type:'doubtful',fixtureId:'af:12'}},
  {id:'d',value:50,status:{type:'ok',fixtureId:'af:12'}},
 ];
 const form = estimateTeamForm(recent,players,'af:12'), unadjusted = estimateTeamForm(recent,players,'af:13');
 assert.equal(form.data.absencePenalty,10);
 assert.equal(unadjusted.score-form.score,10);
 assert.equal(estimateTeamForm(recent,players.slice(0,1),'af:12').data.absencePenalty,25);
 assert.notEqual(form.revision,unadjusted.revision);
 assert.equal(estimateTeamForm([],players,'af:12'),null);
});

test('daily Serie A job saves changes as history, while team detail reads current totals and five final matches',async()=>{
 const db=new PGlite(), connect=async()=>({query:(sql,args)=>db.query(sql,args),release(){}});
 try{
  await db.exec(`CREATE SCHEMA fanta;
   CREATE TABLE fanta.bar_seriea_matches(id text PRIMARY KEY,data jsonb);
   CREATE TABLE fanta.jobs(id text PRIMARY KEY,data jsonb);
   CREATE TABLE fanta.clubs(id text PRIMARY KEY,name text);
   CREATE TABLE fanta.players(id text PRIMARY KEY,club_id text,data jsonb);
   INSERT INTO fanta.clubs VALUES ('ita1','Lazio');
   INSERT INTO fanta.players VALUES ('p1','ita1','{"value":30}'),('p2','ita1','{"value":70}');`);
  await db.exec(await readFile(new URL('../netlify/database/migrations/027_seriea_team_form.sql',import.meta.url),'utf8'));
  const games = Array.from({length:6},(_,i)=>i%2===0 ? fixture(i+1,'Lazio','Como',[2,1]) : fixture(i+1,'Como','Lazio',[1,0]));
  games.push({...fixture(11,'Lazio','Como',[5,4]),status:'LIVE'},
   {...fixture(21,'Lazio','Como',null),status:'NS',apiFootballId:120});
  for(const match of games)await db.query('INSERT INTO fanta.bar_seriea_matches VALUES ($1,$2)',[match.id,JSON.stringify(match)]);
  const config={connect,storage:'rows',season:2026};
  const run=day=>refreshSerieATeamForm({...config,now:Date.parse(date(day))});
  assert.deepEqual(await run(11),{day:'2026-11-11',teams:2,changed:2});
  assert.deepEqual(await run(11),{skipped:true});
  assert.equal((await run(12)).changed,0);
  const first=await readSerieATeam('Lazio',config);
  assert.equal(first.form.day,'2026-11-11');
  assert.deepEqual(first.totals,{gf:{home:6,away:0},gs:{home:3,away:3}});
  assert.equal(first.recent.length,5);
  assert.deepEqual(first.recent.map(m=>[m.gf,m.gs,m.xg]),[[0,1,.92],[2,1,1.38],[0,1,.92],[2,1,1.38],[0,1,.92]]);
  assert.equal(await readSerieATeam('Squadra inesistente',config),null);
  await db.exec(`UPDATE fanta.players SET data=data||'{"status":{"type":"injured","fixtureId":"af:120"}}' WHERE id='p1'`);
  assert.equal((await run(13)).changed,1);
  const latest=await readSerieATeam('Lazio',config);
  assert.equal(latest.form.day,'2026-11-13');
  assert.equal(latest.form.score,Math.max(0,first.form.score-25));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM fanta.seriea_team_form')).rows[0].n,3);
  assert.equal(teamFormDay(Date.parse('2026-11-12T23:10:00Z')),'2026-11-13');
  const markup=serieATeamDetails(latest);
  for (const text of ['6</strong> <b>Gol fatti','3 in casa<br>3 fuori casa','(xG 0,92)','is-win','is-loss','vs Como','Stato di forma'])
   assert.ok(markup.includes(text));
  assert.match(serieATeamDetails({...latest,recent:[{home:true,gf:0,gs:0,xg:null,opponent:'<Parma>'}]}),/is-draw[\s\S]*\(xG –\)[\s\S]*vs &lt;Parma&gt;/);
 } finally { await db.close(); }
});

test('team detail uses the narrow authentication read, scoped input and no standings work on sign-in',async()=>{
 const state = {users:[{id:'viewer',emailVerified:true}],sessions:[{uid:'viewer',token:sha('test-token'),expires:Date.now()+60000}]};
 let reads=0;
 const api = createApi({read:(fn,{kind})=>{assert.equal(kind,'player-auth');return fn(state);},env:{FANTA_SEASON:'2026'},
  serieATeamReader:async (team,{season})=>{reads++;assert.equal(season,2026);return team==='Lazio'?{form:{score:62}}:null;}});
 const request=(team,token)=>api(new Request('https://example.test/api/seriea-team?'+new URLSearchParams({team}),
  {headers:{cookie:'sid='+token}}));
 assert.equal((await request('Lazio','')).status,401);
 assert.equal((await request('   ','test-token')).status,400);
 assert.equal(reads,0);
 assert.deepEqual(await (await request('Lazio','test-token')).json(),{form:{score:62}});
 assert.equal((await request('X','test-token')).status,404);
 assert.equal(reads,2);
});
