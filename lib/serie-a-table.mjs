import {createHash} from 'node:crypto';
import {calculateSerieAStandings} from '../public/serie-a-standings.mjs';

export function updateSerieATable(s){
 const cal=s.football.calendar;
 if(!cal)return;
 const matches=cal.rounds.flatMap(r=>r.matches);
 const key=createHash('sha256').update(JSON.stringify(matches.map(m=>[m.id,m.home,m.away,m.status,m.score,!!m.void]))).digest('hex');
 if(s.football.standings?.key===key)return;
 s.football.standings={key,season:cal.season,updatedAt:new Date().toISOString(),...calculateSerieAStandings(matches),
  note:'Calcolata dai risultati finali salvati. Parità ordinate per differenza reti e gol fatti; eventuali penalizzazioni disciplinari escluse.'};
}
