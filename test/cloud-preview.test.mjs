import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {authorizedPreview,cloudPreviewAccess,previewGate} from '../runtime/preview-gate.mjs';
import {cloudPreviewStore} from '../runtime/cloud-preview-store.mjs';
import {mirrorPreviewLive} from '../runtime/cloud-preview-live.mjs';

const env = {SELFHOST_CLOUD_PREVIEW:'true',SELFHOST_TEST_INSTANCE:'true',SELFHOST_ALLOW_EXTERNAL:'false'};

test('cloud preview scope and socket cookie require the POST key', async () => {
  const security = {env:{...env,SELFHOST_PREVIEW_KEY:'a'.repeat(40)}};
  const url = new URL('https://preview.run.app/_preview/access');
  url.searchParams.set('key', security.env.SELFHOST_PREVIEW_KEY);
  assert.equal(previewGate({method:'GET',headers:{}}, url, security).status, 401);

  const request = Readable.from([Buffer.from(url.searchParams.toString())]);
  request.method = 'POST';
  request.headers = {origin:url.origin};
  const grant = await cloudPreviewAccess(request, url, security);
  assert.equal(grant.status, 303);
  const cookie = grant.headers.get('set-cookie').split(';')[0];
  assert.equal(authorizedPreview({headers:{cookie}}, security), true);
  assert.equal(authorizedPreview({headers:{cookie:cookie+'broken'}}, security), false);
});

test('preview cache supports guarded writes from independent function instances', async () => {
  const db = new PGlite();
  try {
    await db.exec('CREATE SCHEMA fanta');
    await db.exec(await readFile(new URL('../runtime/cloud-preview-schema.sql',import.meta.url),'utf8'));
    const connect = async()=>({query:db.query.bind(db),release(){}});
    const web = cloudPreviewStore({name:'preview-scores',connect});
    const worker = cloudPreviewStore({name:'preview-scores',connect});
    const {etag} = await worker.setJSON('scores', {minute:0},{onlyIfNew:true});
    assert.deepEqual(await web.get('scores',{type:'json'}), {minute:0});
    const writes = await Promise.all([web,worker].map(store=>store.setJSON('scores',{minute:1},{onlyIfMatch:etag})));
    assert.equal(writes.filter(x=>x.modified).length,1);
    assert.deepEqual(await web.get('scores',{type:'json'}),{minute:1});
  } finally { await db.close(); }
});

test('live function keeps the preview isolated and publishes only current scores', async () => {
  const now = Date.parse('2026-11-29T11:32:00Z');
  const latest = new Date(now).toISOString();
  const fixture = {id:'today',status:'NS'};
  const protectedFixture = {id:'other',status:'NS'};
  const state = {football:{calendar:{rounds:[{matches:[fixture,protectedFixture]}]}}};
  const options = {env,now,
    getPlan:async()=>({fixtures:[{id:'today',kickoff:'2026-11-29T11:30:00Z'}]}),
    fetcher:async()=>Response.json({matches:[{id:'today',status:'LIVE',liveScore:[0,0],clock:"2'",scoreUpdatedAt:latest},
      {id:'other',status:'FT',score:[5,0],scoreUpdatedAt:latest}]}),
    patch:async(ids,apply)=>{
      assert.deepEqual(ids,['today']);
      return {result:apply(state), matches:[fixture]};
    },
    publish:async rows=>assert.equal(rows[0].clock,"2'"),
    notify:async payload=>assert.deepEqual(payload,{barOnly:true})};
  await assert.rejects(mirrorPreviewLive({...options,env:{...env,SELFHOST_TEST_INSTANCE:'false'}}), /isolated/);
  assert.deepEqual(await mirrorPreviewLive(options), {checked:1,updated:1});
  assert.deepEqual(await mirrorPreviewLive(options), {checked:1,updated:0});
  assert.equal(protectedFixture.status,'NS');
});
