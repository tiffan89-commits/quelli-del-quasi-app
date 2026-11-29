import {randomUUID} from 'node:crypto';

// The staging cache is shared by Cloud Run and the scheduled function.
export function cloudPreviewStore({name, connect=async()=> (await import('../lib/db.mjs')).connection()}) {
  async function query(sql, args) {
    const client = await connect();
    try { return await client.query(sql, args); }
    finally { client.release(); }
  }

  async function getWithMetadata(key, {type='text'}={}) {
    const {rows:[row]} = await query(
      'SELECT data, etag, metadata FROM fanta.cloud_preview_blobs WHERE store=$1 AND key=$2',
      [name, String(key)]);
    if (!row) return null;
    return {...row, data:type==='json' ? row.data : JSON.stringify(row.data)};
  }

  async function setJSON(key, value, {onlyIfMatch, onlyIfNew=false, metadata={}}={}) {
    const etag = randomUUID();
    const args = [name, String(key), JSON.stringify(value), etag, JSON.stringify(metadata)];
    const update = 'SET data=EXCLUDED.data, etag=EXCLUDED.etag, metadata=EXCLUDED.metadata';
    const {rows} = onlyIfMatch
      ? await query(`UPDATE fanta.cloud_preview_blobs SET data=$3, etag=$4, metadata=$5
          WHERE store=$1 AND key=$2 AND etag=$6 RETURNING etag`, [...args, onlyIfMatch])
      : await query(`INSERT INTO fanta.cloud_preview_blobs (store,key,data,etag,metadata) VALUES ($1,$2,$3,$4,$5)
          ON CONFLICT (store,key) ${onlyIfNew ? 'DO NOTHING' : 'DO UPDATE '+update} RETURNING etag`, args);
    return rows.length ? {modified:true, etag} : {modified:false};
  }

  return {
    getWithMetadata, setJSON,
    async get(key, options) { return (await getWithMetadata(key, options))?.data ?? null; },
    async delete(key) { await query('DELETE FROM fanta.cloud_preview_blobs WHERE store=$1 AND key=$2', [name, String(key)]); },
  };
}
