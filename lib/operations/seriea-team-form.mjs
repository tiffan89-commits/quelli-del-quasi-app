import {connection} from '../db.mjs';
import {barCalendarRows,barStorageMode} from '../storage-mode.mjs';
import {normalizeTeam} from '../calendar.mjs';
import {buildTeamForms,summarizeSerieATeam} from '../seriea-team-form.mjs';
import {beginBackgroundWrite} from './background-db.mjs';

const romeDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Rome', year:'numeric', month:'2-digit', day:'2-digit'});
export const teamFormDay = at => romeDate.format(at);

function fixtureQuery(storage, singleTeam) {
 const xg = side => `jsonb_path_query_first(m#>'{details,statistics}',
  '$[*] ? (@.side == "${side}").statistics[*] ? (@.type == "expected_goals" || @.type == "Expected Goals").value')`;
 const quotes = ['1','X','2'].map(key=>{
  const quote = `m->'frozen'->'${key}'`;
  return `'${key}',jsonb_build_object('value',${quote}->'value','provider',${quote}->'provider',
   'estimated',${quote}->'estimated','acquiredAt',${quote}->'acquiredAt')`;
 }).join(',');
 return `SELECT m->>'id' AS id,m->>'home' AS home,m->>'away' AS away,
  m->>'kickoff' AS kickoff,m->>'status' AS status,m->'score' AS score,m->'void' AS void,
  ${xg('home')} AS "homeXg",${xg('away')} AS "awayXg"
  ${singleTeam ? '' : `,coalesce(m->>'apiFootballId',m#>>'{details,matchInfo,fixture,id}') AS "apiId",
   jsonb_build_object(${quotes}) AS frozen`}
  FROM ${barCalendarRows(storage)}
  WHERE ${storage === 'rows' ? 'fixture.id' : "m->>'id'"} LIKE ('seriea:'||$1::int::text||':%')
   ${singleTeam ? "AND $2 IN (m->>'home',m->>'away')" : ''}`;
}

export async function readSerieATeam(team, {connect=connection,season=Number(process.env.FANTA_SEASON||2026),storage=barStorageMode()}={}) {
 const c = await connect();
 try {
  const {rows:[result]} = await c.query(`SELECT
   (SELECT jsonb_agg(fixture) FROM (${fixtureQuery(storage,true)}) fixture) AS fixtures,
   (SELECT jsonb_build_object('score',score,'day',day) FROM fanta.seriea_team_form
    WHERE season=$1 AND team=$3 ORDER BY day DESC LIMIT 1) AS form`,[season,team,normalizeTeam(team)]);
  if (!result.fixtures) return null;
  return {...summarizeSerieATeam(result.fixtures,team),form:result.form};
 } finally { c.release(); }
}

export async function refreshSerieATeamForm({connect=connection,season=Number(process.env.FANTA_SEASON||2026),
 storage=barStorageMode(), now=Date.now()}={}) {
 const day = teamFormDay(now), job = 'seriea-team-form:daily:' + season, c = await connect();
 try {
  await beginBackgroundWrite(c);
  const {rows:[lock]} = await c.query('SELECT pg_try_advisory_xact_lock(826530,$1::integer) AS acquired',[season]);
  if (!lock.acquired) { await c.query('ROLLBACK'); return {busy:true}; }
  const {rows:[prior]} = await c.query("SELECT data->>'day' AS day FROM fanta.jobs WHERE id=$1",[job]);
  if (prior?.day >= day) { await c.query('COMMIT'); return {skipped:true}; }
  const {rows:matches} = await c.query(fixtureQuery(storage,false),[season]);
  const {rows:players} = await c.query(`SELECT p.id,c.name AS team,p.data->'value' AS value,p.data->'status' AS status
   FROM fanta.players p JOIN fanta.clubs c ON c.id=p.club_id
   WHERE coalesce(p.data->>'active','true')<>'false' ORDER BY p.id`);
  const forms = buildTeamForms(matches,players,now);
  const saved = await c.query(`INSERT INTO fanta.seriea_team_form(season,team,day,score,revision,data)
   SELECT $1,u.team,$2,u.score,u.revision,u.data
   FROM jsonb_to_recordset($3::jsonb) AS u(team text,score smallint,revision text,data jsonb)
   WHERE u.revision IS DISTINCT FROM
    (SELECT revision FROM fanta.seriea_team_form WHERE season=$1 AND team=u.team ORDER BY day DESC LIMIT 1)
   ON CONFLICT (season,team,day) DO UPDATE SET score=excluded.score,revision=excluded.revision,data=excluded.data`,
   [season,day,JSON.stringify(forms)]);
  const report = {day,teams:forms.length,changed:saved.rowCount??saved.affectedRows??0};
  await c.query('INSERT INTO fanta.jobs(id,data) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET data=excluded.data',
   [job,JSON.stringify(report)]);
  await c.query('COMMIT');
  return report;
 } catch (error) {
  await c.query('ROLLBACK').catch(()=>{});
  throw error;
 } finally { c.release(); }
}
