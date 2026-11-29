import {isDeepStrictEqual} from 'node:util';
import {configure} from './config.mjs';
import {notifySportsSaved} from './sports-notifications.mjs';
import {operationalStore} from '../lib/operations/store.mjs';
import {patchSports} from '../lib/operations/sports-db.mjs';
import {publishMatches} from '../lib/operations/workflows.mjs';

const source = 'https://quellidelquasi.com/.netlify/functions/public-football';
const statuses = new Set(['LIVE', 'FT', 'AET', 'PEN', 'PST', 'CANC', 'SUSP', 'ABD']);
const fields = ['status', 'score', 'liveScore', 'clock', 'phase', 'officialConfirmed', 'clockUpdatedAt', 'scoreUpdatedAt'];
const hour = 3600000;

export function mergeMirroredMatch(match, incoming) {
  if (!incoming || !statuses.has(incoming.status) || !Number.isFinite(Date.parse(incoming.scoreUpdatedAt))) return;
  if (Date.parse(incoming.scoreUpdatedAt) < Date.parse(match.scoreUpdatedAt)) return;
  for (const key of fields) if (incoming[key] !== undefined) match[key] = incoming[key];
  if (incoming.eventsAt && !(Date.parse(incoming.eventsAt) < Date.parse(match.details?.updatedAt))) {
    match.details = {...match.details, updatedAt:incoming.eventsAt};
    if (Array.isArray(incoming.events)) match.details.events = incoming.events;
    if (Array.isArray(incoming.statistics)) match.details.statistics = incoming.statistics;
  }
}

export async function mirrorPreviewLive({env=process.env, now=Date.now(), fetcher=fetch,
  getPlan=()=>operationalStore().get('calendar', {type:'json'}), patch=patchSports,
  publish=publishMatches, notify=notifySportsSaved}={}) {
  if (env.SELFHOST_CLOUD_PREVIEW!=='true' || env.SELFHOST_TEST_INSTANCE!=='true' || env.SELFHOST_ALLOW_EXTERNAL==='true') {
    throw Error('Cloud live mirror requires isolated preview settings');
  }
  const plan = await getPlan();
  if (!Array.isArray(plan?.fixtures)) throw Error('Missing preview fixture calendar');
  const tracked = new Set(plan.fixtures.filter(f=> {
    const kickoff = Date.parse(f.kickoff);
    return kickoff <= now && now-kickoff <= 4*hour;
  }).map(f=>f.id));
  if (!tracked.size) return {checked:0, updated:0};

  const response = await fetcher(source, {redirect:'error', signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw Error('Live mirror source unavailable');
  const {matches} = await response.json();
  if (!Array.isArray(matches)) throw Error('Live mirror received an invalid score snapshot');
  const incoming = new Map(matches.filter(m=>tracked.has(m?.id) && statuses.has(m.status)).map(m=>[m.id,m]));
  if (!incoming.size) return {checked:tracked.size, updated:0};

  const result = await patch([...incoming.keys()], state=> {
    let updated = 0;
    for (const round of state.football.calendar.rounds) for (const match of round.matches) {
      const before = structuredClone(match);
      mergeMirroredMatch(match, incoming.get(match.id));
      if (!isDeepStrictEqual(before, match)) updated++;
    }
    return updated;
  }, {sportsStorage:'rows'});
  await publish(result.matches);
  // A retry also sends the notification if the previous invocation failed after COMMIT.
  await notify({barOnly:true});
  return {checked:tracked.size, updated:result.result};
}

export async function previewLive(request, response) {
  if (request.method!=='POST') return response.status(405).end();
  try {
    configure();
    const result = await mirrorPreviewLive();
    console.info('QUASI_CLOUD_PREVIEW_LIVE', JSON.stringify(result));
    return response.status(200).json(result);
  } catch(error) {
    console.error('QUASI_CLOUD_PREVIEW_LIVE_ERROR', error.code||error.name);
    return response.status(503).json({error:'Aggiornamento del collaudo non riuscito'});
  }
}
