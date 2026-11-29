import {readFile} from 'node:fs/promises';
import {configure} from './config.mjs';
import {connection,closeDatabase} from '../lib/db.mjs';
import {operationalStore,publicStore} from '../lib/operations/store.mjs';

configure();
if(process.env.SELFHOST_CLOUD_PREVIEW!=='true'||process.env.SELFHOST_TEST_INSTANCE!=='true'||
  new URL(process.env.DATABASE_URL).pathname!=='/quasi_preview')throw Error('Serve il database isolato del collaudo');

const input=process.argv[2];
const {calendar,scores}=JSON.parse(await readFile(input,'utf8'));
if(!Array.isArray(calendar?.fixtures)||!Array.isArray(scores?.matches))throw Error('Snapshot incompleto');
const client=await connection();
try {
  await client.query('BEGIN');
  await client.query(await readFile(new URL('./cloud-preview-schema.sql',import.meta.url),'utf8'));
  await client.query(`UPDATE public.fanta_state SET payload=payload||$1::jsonb WHERE id=1`,[JSON.stringify({
    sessions:[], accountTokens:[], socialAttempts:[], socialPending:[], adminChallenges:[],
    mailOutbox:[], chatSubscriptions:[], chatPushOutbox:[], reminderOutbox:[]
  })]);
  await client.query('COMMIT');
  await operationalStore().setJSON('calendar',calendar,{onlyIfNew:true});
  await publicStore().setJSON('scores',scores,{onlyIfNew:true});
  const {rows:[count]}=await client.query(`SELECT
    (SELECT count(*)::int FROM fanta.leagues) AS leagues,
    (SELECT count(*)::int FROM fanta.teams) AS teams,
    (SELECT count(*)::int FROM fanta.bar_seriea_matches) AS fixtures`);
  console.info(JSON.stringify(count));
} catch(error) {
  await client.query('ROLLBACK').catch(()=>{});
  throw error;
} finally {
  client.release();
  await closeDatabase();
}
