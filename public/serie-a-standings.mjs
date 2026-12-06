const liveStatuses=new Set(['LIVE','1H','HT','2H','ET','BT','P','INT']);
export const isSerieALive=match=>!match.void&&liveStatuses.has(match.status);

function emptyTeam(name){
 return {name,played:0,won:0,drawn:0,lost:0,gf:0,gs:0,dr:0,points:0,homePlayed:0,homeWon:0,awayPlayed:0,awayWon:0};
}

function addResult(team,gf,gs,venue){
 team.played++;
 team[venue+'Played']++;
 team.gf+=gf;
 team.gs+=gs;
 if(gf>gs){team.won++;team[venue+'Won']++;team.points+=3;}
 else if(gf<gs)team.lost++;
 else {team.drawn++;team.points++;}
}

export function calculateSerieAStandings(matches,{includeLive=false}={}){
 const teams=new Map();
 let finals=0;
 // Rebuild from canonical fixtures so each result, provisional or final, contributes once.
 for(const match of matches){
  if(!match.home||!match.away||match.home===match.away)continue;
  for(const name of [match.home,match.away])if(!teams.has(name))teams.set(name,emptyTeam(name));
  const home=teams.get(match.home),away=teams.get(match.away);
  const live=includeLive&&isSerieALive(match),final=match.status==='FT'&&!match.void;
  if(live)home.live=away.live=true;
  if(!live&&!final)continue;
  const score=live?match.liveScore:match.score;
  if(!Array.isArray(score)||score.length!==2||!score.every(n=>Number.isInteger(n)&&n>=0))continue;
  if(final)finals++;
  addResult(home,score[0],score[1],'home');
  addResult(away,score[1],score[0],'away');
 }
 const rows=[...teams.values()];
 for(const team of rows){
  team.dr=team.gf-team.gs;
  team.homeWinPct=team.homePlayed?Math.round(1000*team.homeWon/team.homePlayed)/10:null;
  team.awayWinPct=team.awayPlayed?Math.round(1000*team.awayWon/team.awayPlayed)/10:null;
 }
 rows.sort((a,b)=>b.points-a.points||b.dr-a.dr||b.gf-a.gf||a.name.localeCompare(b.name));
 return {finals,rows};
}
