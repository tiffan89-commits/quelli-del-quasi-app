import {createHash,randomBytes} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {configure} from '../runtime/config.mjs';
import {connection,closeDatabase} from '../lib/db.mjs';
import {barAccessible} from '../public/src/league-game-access.mjs';

const [output,keyPath]=process.argv.slice(2);
const origin=configure().origin;
const db=new URL(process.env.DATABASE_URL);
if(process.env.SELFHOST_CLOUD_PREVIEW!=='true'||process.env.SELFHOST_TEST_INSTANCE!=='true'||
  db.pathname!=='/quasi_preview'||db.hostname!=='127.0.0.1'||db.port!=='55437')throw Error('Use only the cloud preview database via the test proxy');

const previewKey=(await readFile(keyPath,'utf8')).trim();
const client=await connection();
try {
  const {rows}=await client.query(`SELECT u->>'id' AS uid, l.id AS league, l.data AS rules
    FROM public.fanta_state s CROSS JOIN LATERAL jsonb_array_elements(s.payload->'users') u
    JOIN fanta.bar_league_state l ON EXISTS(SELECT 1 FROM jsonb_array_elements(l.data->'members') m WHERE m->>'uid'=u->>'id')
    WHERE s.id=1 AND u->>'emailVerified'='true' AND u->>'adminOnly' IS DISTINCT FROM 'true'
      AND u->>'demo' IS DISTINCT FROM 'true' AND coalesce(l.data->>'demo','false')<>'true'
      AND EXISTS(SELECT 1 FROM fanta.teams t WHERE t.user_id=u->>'id')
    ORDER BY l.position, u->>'id'`);
  const target=rows.find(r=>barAccessible(r.rules,r.uid));
  if(!target)throw Error('No eligible league member in the test copy');
  const sid=randomBytes(32).toString('base64url');
  const expires=Date.now()+8*3600000;
  const session={uid:target.uid,token:createHash('sha256').update(sid).digest('hex'),expires};
  await client.query("UPDATE public.fanta_state SET payload=jsonb_set(payload,'{sessions}', (payload->'sessions')||$1::jsonb) WHERE id=1",[JSON.stringify([session])]);
  await writeFile(output,JSON.stringify({origin,previewKey,sid,league:target.league}),{flag:'wx',mode:0o600});
  console.log('Sessione di collaudo isolata pronta');
} finally {client.release();await closeDatabase();}
