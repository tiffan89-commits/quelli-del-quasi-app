import {createHash} from 'node:crypto';
import {poissonProbabilities} from './bar-fanta-odds.mjs';
import {normalizeTeam} from './calendar.mjs';

const finished = new Set(['FT', 'AET', 'PEN']);
const unavailable = new Set(['injured', 'suspended', 'unavailable']);
const points = (gf, gs) => gf > gs ? 3 : gf === gs ? 1 : 0;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const numeric = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const expectedGoals = value => {
 const n = numeric(value);
 return n != null && n >= 0 ? n : null;
};
const validFinal = m => finished.has(m.status) && !m.void && Number.isFinite(Date.parse(m.kickoff)) &&
 Array.isArray(m.score) && m.score.length === 2 && m.score.every(n => Number.isInteger(n) && n >= 0);

function expectedPoints(match, home) {
 const quotes = ['1', 'X', '2'].map(key => match.frozen?.[key]);
 if (quotes.every(q => q?.provider === 'API-FOOTBALL' && !q.estimated && Number(q.value) > 1 &&
     Number.isFinite(Number(q.value)) && Date.parse(q.acquiredAt) < Date.parse(match.kickoff))) {
  const [h, d, a] = quotes.map(q => 1 / Number(q.value));
  return {source:'odds', points:(3 * (home ? h : a) + d) / (h + d + a)};
 }
 const h = expectedGoals(match.homeXg), a = expectedGoals(match.awayXg);
 if (h == null || a == null) return {source:null, points:null};
 const probabilities = poissonProbabilities(h, a);
 return {source:'xg', points:3 * probabilities[home ? '1' : '2'] + probabilities.X};
}

export function summarizeSerieATeam(matches, team, {includeExpected=false}={}) {
 const key = normalizeTeam(team);
 const totals = {gf:{home:0, away:0}, gs:{home:0, away:0}};
 const recent = matches.filter(m => validFinal(m) && [m.home, m.away].some(name => normalizeTeam(name) === key))
  .sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff) || a.id.localeCompare(b.id))
  .map((match, index) => {
   const home = normalizeTeam(match.home) === key, venue = home ? 'home' : 'away';
   const gf = match.score[home ? 0 : 1], gs = match.score[home ? 1 : 0];
   totals.gf[venue] += gf;
   totals.gs[venue] += gs;
   if (index >= 5) return null;
   return {id:match.id, kickoff:match.kickoff, home, opponent:home ? match.away : match.home,
    gf, gs, xg:expectedGoals(home ? match.homeXg : match.awayXg),
    ...(includeExpected ? {expected:expectedPoints(match,home)} : {})};
  }).filter(Boolean);
 return {totals, recent};
}

function playerAvailability(players, nextMatchId) {
 let rosterValue = 0, missingValue = 0;
 const absences = [];
 for (const player of players) {
  const value = Math.max(1, numeric(player.value) ?? 1);
  rosterValue += value;
  if (!nextMatchId || player.status?.fixtureId !== nextMatchId || !unavailable.has(player.status.type)) continue;
  missingValue += value;
  absences.push([player.id, player.status.type, value]);
 }
 return {rosterValue, absences, penalty:rosterValue ? Math.min(25, 100 * missingValue / rosterValue) : 0};
}

export function estimateTeamForm(recent, players, nextMatchId) {
 if (!recent.length) return null;
 let earned = 0, weightSum = 0, deviation = 0, expectedWeight = 0;
 for (const [i, match] of recent.entries()) {
  const weight = 5 - i, actual = points(match.gf, match.gs);
  earned += weight * actual;
  weightSum += weight;
  if (match.expected.points == null) continue;
  deviation += weight * (actual - match.expected.points);
  expectedWeight += weight;
 }
 const results = earned / (3 * weightSum);
 const versusExpected = expectedWeight ? clamp(.5 + deviation / (3 * expectedWeight), 0, 1) : .5;
 const availability = playerAvailability(players, nextMatchId);
 const score = Math.round(clamp(65 * results + 35 * versusExpected - availability.penalty, 0, 100));
 const revision = createHash('sha256').update(JSON.stringify([1, recent, availability])).digest('hex');
 return {score, revision, data:{version:1, results, versusExpected, absencePenalty:availability.penalty}};
}

export function buildTeamForms(matches, players, at) {
 const next = new Map(), roster = new Map(), names = new Map();
 for (const match of [...matches].sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff))) {
  for (const name of [match.home, match.away]) {
   const key = normalizeTeam(name);
   names.set(key, name);
   if ((match.status == null || ['NS', 'TBD'].includes(match.status)) && Date.parse(match.kickoff) > at && !next.has(key))
    next.set(key, Number(match.apiId) > 0 ? 'af:' + match.apiId : null);
  }
 }
 for (const player of players) {
  const key = normalizeTeam(player.team);
  if (!roster.has(key)) roster.set(key, []);
  roster.get(key).push(player);
 }
 return [...names].flatMap(([team, name]) => {
  const {recent} = summarizeSerieATeam(matches,name,{includeExpected:true});
  const form = estimateTeamForm(recent, roster.get(team) ?? [], next.get(team));
  return form ? [{team, ...form}] : [];
 });
}
