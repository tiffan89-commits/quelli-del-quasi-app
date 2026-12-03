import {presidentPanel,settingsFooter} from '../president-panel.mjs';
import {readDateTime} from '../site-datetime.mjs';
import {fantaPresidentTool,presidentBack} from '../president-workspace.mjs';
import {bindPullDown,bindSwipeBack} from '../match-page.mjs';
import {animatePaneChange} from '../pane-swipe.mjs';
import {backButton,bindScreenBack} from '../back-navigation.mjs';
import {patchRegion} from '../live-channel.mjs';
import {placeAppFooter} from '../app-footer.mjs';
import {createSportsPush} from '../sports-push.mjs';
import {paintAuctionBadges} from '../auction-index.mjs';
import {applyLeagueTheme,leagueIdentityKey,leagueName,linkedLeagueIdentity,paintLeagueIdentity} from '../league-theme.mjs';
import {bindLeagueIdentityForm} from '../league-identity-form.mjs';
import {linkedInvite} from './league-invite.mjs';
import {watchAuction,auctionClockOffset} from './auction-watch.mjs';
import {createAuctionSocket} from './auction-socket.mjs';
import {withHomeVotes} from './home-votes.mjs';
import {animateStudioFlip,filterStudioBench,flipStudio,renderStudio,studioTap,studioDraft} from './formazione-studio.mjs';
import {bestLineup,nextEmptySlot} from './squadra.mjs';
import {readAppRoute,writeAppRoute} from '../routes.mjs';
import {createFantaSlips,playableFantaSlip} from './schedine.mjs';
import {bindLeagueGameAccess,fantaAccessible,nativeFantaAccessible} from '../league-game-access.mjs';
import {sportsWindowActive} from '../sports-window.mjs';
import {retainAppHeader} from '../mode-switch.mjs';
import {fantaReminder,bindPresidentReminders,renderPresidentReminders} from '../president-reminders.mjs';
// Controllore del Fanta: tiene modalità, lega e tab correnti, chiede i dati all'api e disegna.
// mountFanta(root, {api}) è l'unica entrata: l'anteprima passa l'api finta, l'app vera quella su /fanta-api.
import { topBar, tabBar, FANTA_TABS } from './shell.mjs';
import {fantaHomeStatus,openLeagueSheet} from '../v2/league-switcher.mjs';
import {renderHome,renderFantaStories,homeTeam,tickCountdowns} from './home.mjs';
import {restoreRoundCalendarScroll} from '../round-calendar.mjs';
import {openHomeStory} from '../home-stories.mjs';
import {tickHomeCountdowns} from '../home-social.mjs';
import { renderGiornata, renderPlayerSheet, findPlayer } from './giornata.mjs';
import { renderSquadra, renderRosterTab, renderTeamRoster, renderPickSheet, renderBenchSheet, draftFrom, lineupOf, sameLineup, withFormation, assign, unassign, benchAdd, benchRemove, benchMove, missingOf, canDropOn, dropOn, quickAdd, benchAll, TEAM_CALENDAR_PAGE } from './squadra.mjs';
import {bindLineupPitch,setPitchFlip} from '../lineup-pitch.mjs';
import { enableDrag } from './trascina.mjs';
import { renderAsta, renderListoneSheet, renderListoneRows, renderAssignConfirm, tickAuction, auctionAudio, bidState, bidAmount } from './asta.mjs';
import { auctionWizard, renderAuctionWizard } from './auction-wizard.mjs';
import { renderLega,renderFantaPresident } from './lega.mjs';
import {bindLeagueWorkspace,fantaLeagueFallback,leagueWorkspace} from '../league-workspace.mjs';
import { renderIo, renderDemoInfo } from './io.mjs';
import { renderPilotPicker,renderPilotConfirm,renderPilotInfo } from './pilota.mjs';
import {renderMarketConfirm} from './mercato.mjs';
import {createRosterEditor} from './roster-editor.mjs';
import { esc } from './formato.mjs';
import {competitionSwitcher} from './competitions-ui.mjs';
import {renderTeamChoices} from './team-choices.mjs';
import {createTradePanel} from './trades.mjs';
import {bindAppInvites} from '../app-invite.mjs';
import {bindStyledSelects,closeStyledSelect} from '../styled-select.mjs';

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch {} },
};
import {AUCTION_TYPES as auctionTitles} from '../auction-formats.mjs';

// demo: true = dati di prova (chi non ha accesso al Fanta vero, o chi prova dalla landing): banner fisso,
// spiegazione al primo ingresso e avvisi quando "salva" qualcosa, perché niente resta salvato davvero.
export function mountFanta(root, { api, bootstrap = null, demo = false, barLeagues = [], slipServices = null, initialTab = 'oggi', viewerId='demo-user', onModeChange = () => {} }) {
  const kind=demo===true?'public':demo||null;
  const entryRoute=readAppRoute();
  const lifecycle=new AbortController();let destroyed=false,suspended=false;
  const on=(target,type,fn,options={})=>target?.addEventListener(type,event=>{if(!suspended&&!destroyed)fn(event);},{...options,signal:lifecycle.signal});
  const ui = {
    me: null,
    pilot:null,
    teamChoices:[],choiceLeagueId:null,claimingTeam:null,choiceError:null,
    io: { saved: false },
    mode: store.get('qdq:mode') === 'bar' ? 'bar' : 'fanta',
    tab: entryRoute?.mode==='fanta'?entryRoute.page:initialTab,
    adminTool:entryRoute?.mode==='fanta'?fantaPresidentTool(entryRoute.page,entryRoute.section):null,
    studio:null,
    competitionId:entryRoute?.competition||null,
    leagueId:readAppRoute()?.league||store.get('qdq:fantaLeague'),
    leagues: [],
    home: null,
    error: null,
    sheet: null, // 'leagues' | { player: id } | { pick: slot } | { bench: true }
    // Squadra: dati dal server + bozza della formazione non ancora salvata
    squadra: { data: null, draft: null, sub: 'formazione', dirty: false, saving: false, error: null, moved: null },
    // Asta: stato letto ogni secondo, scarto d'orologio col server, cosa sta scrivendo/scegliendo l'utente
    asta: { data: null, players: null, offset: 0, amount: null, error: null, query: '', role: 'tutti', picking: null, callAmount: null },
    // Lega: sezione aperta, giornata aperta nel calendario, modulo "nuova asta" dell'admin
    lega: { data: null, sub: 'classifica', openRound: null, calendarScroll: null, copied: false },
    // Giornata
    roundNumber: null,
    round: null,
    matchupId: null,
    matchup: null,
    side: 'home',
    liveFlips:new Set(),liveFrom:null,liveError:null,
  };
  let timer=null,request=0,openingHomeLineup=false,lastStudioTap=null,studioDrag;
  let studioBeforeDrag=null;

  const slips=createFantaSlips({services:slipServices,redraw:()=>render(),teamResolver:name=>ui.home?.standings?.find(s=>s.team.name===name)?.team,loadMatchup:(context,round,match)=>api.matchup(context.leagueId,round.number,match.nativeId||match.id)});
  const slipContext=()=>({leagueId:league()?.id,competitionId:ui.home?.competition?.id||ui.lega.data?.competition?.id,enabled:linkedBar()?.fantaSlipsEnabled??league()?.slipsEnabled});
  const league = () => ui.teamChoices.find(l=>l.id===ui.choiceLeagueId)||ui.leagues.find(l => l.id === ui.leagueId) || ui.leagues[0];
  const fantaPaused=()=>!nativeFantaAccessible(league(),viewerId)||!fantaAccessible(linkedBar(),viewerId);
  const trades=createTradePanel({root,api,signal:lifecycle.signal,context:()=>({
    id:league()?.id,management:inPresidentTool('scambi'),back:presidentBack(ownsLinkedBar()),active:!destroyed&&!suspended&&!fantaPaused()&&ui.mode==='fanta'&&!ui.choiceLeagueId&&!document.hidden&&navigator.onLine!==false,
  }),onStatus:syncTradeStory,onRosterChange:id=>{
    api.invalidateReads?.();ui.squadra.loadedAt=0;ui.asta.data=null;
    if(ui.tab==='squadra')void loadTeam({keepView:true});
    void api.home(id).then(home=>{
      if(destroyed||suspended||league()?.id!==id)return;
      ui.home=home;hydrateHomeVotes();
      if(ui.tab==='oggi')render();
    }).catch(()=>{});
  }});
  let matchStories={key:null},tradeStory=null,tradeStoryJob=null;
  function storyKey(home=ui.home){
    return home?[home.league.id,home.competition?.id,home.lastResult?.round,home.lastResult?.matchupId,home.nextLineup?.round,home.round.number,home.round.state].join(':'):null;
  }
  function homeSocialData(){
    return {...ui.home,viewerId,storyData:{
      ...(matchStories.key===storyKey()?matchStories:{}),
      ...(tradeStory?.league===league()?.id?{tradeCount:tradeStory.count,tradeVersion:tradeStory.version}:{})
    }};
  }
  function paintHomeStories(){
    const slot=root.querySelector('.fanta-home .bar-home-stories');
    if(!destroyed&&!suspended&&ui.tab==='oggi'&&ui.home&&slot)patchRegion(slot,renderFantaStories(homeSocialData()));
  }
  function syncTradeStory(id,status,force){
    if(!status.open){
      if(tradeStoryJob?.id===id)tradeStoryJob=null;
      if(tradeStory?.league===id){tradeStory=null;paintHomeStories();}
      return;
    }
    if(ui.tab!=='oggi'||!ui.home||league()?.id!==id)return;
    const pending=Number(status.pending)||0;
    if(!api.trades){
      tradeStory={league:id,count:pending};paintHomeStories();return;
    }
    if(tradeStoryJob||!force&&tradeStory?.league===id&&tradeStory.pending===pending&&Date.now()-tradeStory.checked<60000)return;
    const job={id};tradeStoryJob=job;
    void api.trades(id).then(data=>{
      if(tradeStoryJob!==job||destroyed||league()?.id!==id)return;
      const active=(data.open?data.requests||[]:[]).filter(item=>item.status==='pending');
      const version=active.map(item=>item.id+':'+item.revision).sort().join('|');
      tradeStory={league:id,count:active.length,pending,version,checked:Date.now()};paintHomeStories();
    }).catch(()=>{
      if(tradeStoryJob!==job||destroyed||league()?.id!==id)return;
      tradeStory={league:id,count:pending,pending,checked:Date.now()};paintHomeStories();
    }).finally(()=>{if(tradeStoryJob===job)tradeStoryJob=null;});
  }
  function hydrateHomeStories(){
    const home=ui.home,key=storyKey(home);
    if(!home||!key||matchStories.key===key)return;
    const id=home.league.id,teamId=home.me.teamId;
    const details={key};matchStories=details;
    const findMine=async number=>(await api.round(id,number)).matchups.find(match=>match.isMine||[match.home?.team?.id,match.away?.team?.id].includes(teamId));
    const tasks=[];
    if(home.lastResult?.round&&api.matchup){
      const last=home.lastResult;
      tasks.push((async()=>{
        const matchupId=last.matchupId|| (api.round?(await findMine(last.round))?.id:null);
        if(matchupId)details.lastMatch=await api.matchup(id,last.round,matchupId);
      })());
    }
    if(api.round&&home.nextLineup?.round&&home.nextLineup.round!==home.round.number){
      tasks.push(findMine(home.nextLineup.round).then(fixture=>{details.nextFixture=fixture;}));
    }
    if(api.round&&home.round.state==='in-corso'&&!home.match?.id&&!home.match?.matchupId){
      tasks.push(findMine(home.round.number).then(fixture=>{details.liveMatchup=fixture?.id;}));
    }
    if(tasks.length)void Promise.allSettled(tasks).then(()=>{
      if(matchStories!==details||storyKey()!==key||destroyed||suspended||ui.tab!=='oggi')return;
      paintHomeStories();if(details.liveMatchup)void sportsStream.wake();
    });
  }

  const auctionSound=auctionAudio(window);
  let configuringAuction=false,auctionAudioChosen=false;
  let pendingAuctionNavigation=null,replayingAuctionNavigation=false;

  let leagueWorkspaceView=null;
  const linkedBar=()=>barLeagues.find(b=>b.nativeFantaLink?.leagueId===league()?.id);
  const ownsLinkedBar=()=>linkedBar()?.admin===viewerId;
  const isPresident=()=>league()?.role==='admin';
  const inPresidentTool=tool=>isPresident()&&ui.adminTool===tool;
  const rosterEditor=createRosterEditor({api,context:()=>{
    if(destroyed||suspended||ui.tab!=='presidente'||!inPresidentTool('rose')||!api.rosterEditor)return null;
    const route=readAppRoute(),id=league().id,active=route?.section==='rose'&&route.league===id;
    return {id,teamId:active?route.rosterTeam:null,review:active&&!!route.rosterReview,orders:active&&!!route.rosterOrders,back:presidentBack(ownsLinkedBar())};
  },render:refreshRosterEditor,navigate:({teamId,review,orders,back,replace})=>{
    const route={mode:'fanta',page:'presidente',section:'rose',league:league()?.id,rosterTeam:teamId,rosterReview:review,rosterOrders:orders};
    const previous=readAppRoute(history.state?.qdqPreviousRoute||'');
    if(back&&previous?.mode==='fanta'&&previous.section==='rose'&&previous.league===route.league&&(previous.rosterTeam||null)===(teamId||null)&&!previous.rosterReview&&!previous.rosterOrders){history.back();return;}
    writeAppRoute(route,{replace:!!(back||replace)});render();scrollTo(0,0);
    root.querySelector('.roster-editor-heading h1')?.focus({preventScroll:true});
  },onSaved:id=>{
    if(league()?.id!==id)return;
    ui.home=null;ui.lega.data=null;ui.squadra.loadedAt=0;
  }});
  on(root,'click',event=>rosterEditor.handle(event));
  on(root,'input',event=>rosterEditor.changePrice(event));
  const pendingFormations=()=>fantaReminder(ui.home,linkedBar()?.members);
  let reminderRead={};
  async function refreshLineupReminder(force=false){
    const home=ui.home,id=league()?.id,competition=home?.competition?.id;
    if(demo||destroyed||suspended||document.hidden||!isPresident()||!home?.nextLineup||!['oggi','solleciti'].includes(ui.tab))return;
    const same=reminderRead.id===id&&reminderRead.competition===competition;
    if(same&&(reminderRead.pending||!force&&Date.now()-reminderRead.at<60000))return;
    const read=reminderRead={id,competition,pending:true,at:Date.now()};
    try{
      const next=await api.home(id,{fresh:true});
      if(reminderRead!==read||destroyed||suspended||league()?.id!==id||ui.home?.competition?.id!==competition||next.competition?.id!==competition)return;
      if(JSON.stringify(ui.home.lineupReminder)===JSON.stringify(next.lineupReminder))return;
      ui.home.lineupReminder=next.lineupReminder;
      if(ui.tab==='oggi')patchRegion(root.querySelector('.fanta-social-home'),page());
      if(ui.tab==='solleciti')patchRegion(root.querySelector('.president-reminders'),page());
    }catch{/* Keep the last known status until the next read. */}
    finally{read.pending=false;}
  }
  const goToPresident=()=>ownsLinkedBar()?setMode('bar','admin'):openTab('presidente');
  const currentIdentity=()=>linkedLeagueIdentity(league(),barLeagues);
  function repaintIdentity(){
    if(destroyed||suspended||ui.mode!=='fanta')return;
    const identity=currentIdentity();
    paintLeagueIdentity(identity,'fanta',document);
    const heading=root.querySelector('[data-league-heading]');
    if(heading)heading.textContent=leagueName(identity);
  }
  const demoWorkspace=()=>{
    const data=fantaLeagueFallback(ui.lega.data,linkedBar(),viewerId);
    return data&&ui.tab==='partecipanti'?{...data,isAdmin:false}:data;
  };
  const needsLeagueDetails=tab=>['classifica','regolamento','competizioni'].includes(tab)||tab==='presidente'&&!inPresidentTool('rose')||((demo||!slipServices?.league)&&['lega','partecipanti'].includes(tab));
  function page() {
    if (ui.error) return `<div class="fanta-empty"><h2>Qualcosa non va</h2><p>${esc(ui.error)}</p><button type="button" class="secondary" data-action="retry">Riprova</button></div>`;
    if (ui.mode === 'bar') return `<div class="fanta-empty"><span class="eyebrow">Modalità Bar</span><h2>Qui c'è il Bar che conosci</h2>
      <p>Schedine, Quasi e premi. Nell'app vera questo interruttore apre la parte Bar, con la stessa lega e gli stessi amici.</p>
      <button type="button" class="primary" data-mode="fanta">Torna al Fanta</button></div>`;
    if(ui.tab==='impostazioni')return presidentPanel({mode:'fanta',open:ui.presidentGroup,back:'data-go="lega"',footer:settingsFooter({bridge:true}),groups:slipServices?.account?.groups?.(ui.me?.settings)});
    if(ui.pilot)return renderPilotPicker(ui.pilot);
    if(ui.choiceLeagueId||!ui.leagues.length&&ui.teamChoices.length)return renderTeamChoices(ui.choiceLeagueId?ui.teamChoices.filter(l=>l.id===ui.choiceLeagueId):ui.teamChoices,{busy:ui.claimingTeam,error:ui.choiceError});
    if(ui.me?.access==='full'&&!ui.leagues.length)return '<div class="fanta-empty"><h2>Il Fanta non è ancora attivo</h2><p>Questa lega non ha ancora attivato il Fanta.</p><button class="secondary" data-mode="bar">Torna al Bar</button></div>';
    if(ui.tab==='schedine')return ui.home?slips.render(slipContext()):'<div class="fanta-loading" role="status">Carichiamo la competizione…</div>';
    if(ui.tab==='scambi')return api.trades?trades.render():`<div class="fanta-empty">${backButton('data-go="lega"','Torna alla lega')}<h1>Scambi</h1></div>`;
    if(ui.tab==='presidente'&&inPresidentTool('rose')&&api.rosterEditor)return rosterEditor.page();
    if(ui.tab==='presidente')return renderFantaPresident(ui.lega.data,{...ui.lega,adminTool:isPresident()?ui.adminTool:null,adminBack:presidentBack(ownsLinkedBar()),hasTrades:!!api.trades,
      identity:!linkedBar()&&!league()?.linked&&api.saveLeagueIdentity?currentIdentity():null});
    if (ui.tab==='solleciti'&&isPresident())return renderPresidentReminders('fanta',league().id,pendingFormations());
    if (ui.tab==='oggi'||ui.tab==='solleciti') return ui.home ? renderHome({...homeSocialData(),reminder:isPresident()?pendingFormations():null,balances:homeBalances(),openingLineup:openingHomeLineup,playableSlip:homeSlip()}) : '<div class="fanta-loading" role="status">Carichiamo la tua squadra…</div>';
    if (ui.tab === 'giornata') return renderGiornata({round:ui.round,matchup:ui.matchup,matchupId:ui.matchupId,side:ui.side,flips:ui.liveFlips,error:ui.liveError});
    if (ui.tab === 'squadra') return renderSquadra(ui.squadra);
    if(ui.tab==='asta'){
      const admin=inPresidentTool('asta'),auction=ui.asta.data;
      return admin&&ui.asta.wizard?renderAuctionWizard(ui.asta.wizard):renderAsta(auction&&!admin?{...auction,isAdmin:false}:auction,{...ui.asta,adminView:admin,members:linkedBar()?.members},ui.asta.players);
    }
    if(ui.tab==='lega'||ui.tab==='partecipanti'){
      if(!league())return '<div class="fanta-loading" role="status">Caricamento…</div>';
      const participants=ui.tab==='partecipanti';
      return leagueWorkspace({id:league().id,mode:'fanta',view:participants?'participants':'hub',back:'data-go="lega"',
       fallback:demo?demoWorkspace():participants?null:fantaLeagueFallback(ui.lega.data,linkedBar(),viewerId)});
    }
    if(['classifica','regolamento','competizioni'].includes(ui.tab))return renderLega(ui.lega.data,{...ui.lega,group:ui.tab,identity:currentIdentity(),adminBack:presidentBack(ownsLinkedBar()),adminTool:isPresident()?ui.adminTool:null,accessBar:!demo&&ownsLinkedBar()?linkedBar():null,slipsHtml:slips.ranking(slipContext(),ui.lega.metric||'points')});
    if (ui.tab === 'io') return renderIo(ui.me, ui.leagues, league()?.id, {...ui.io,pilot:league()?.kind==='pilot'}, kind==='public');
    return '';
  }

  const demoBar = () => !(kind||league()?.kind==='pilot') || ui.mode !== 'fanta' ? ''
    : kind === 'pilot'||league()?.kind==='pilot'
      ? `<div class="fanta-demo-bar is-pilot" role="note"><b>PILOTA</b><span>Le squadre senza allenatore le guida il computer · le tue formazioni sono salvate davvero</span><button type="button" data-action="demo-info">Come funziona</button></div>`
      : `<div class="fanta-demo-bar" role="note"><b>DEMO</b><span>Dati di prova: niente viene salvato davvero</span><button type="button" data-action="demo-info">Come funziona</button></div>`;

  function toast(text) {
    if(destroyed||suspended)return;
    document.querySelector('.fanta-toast')?.remove();
    const el = document.createElement('div');
    el.className = 'fanta-toast'; el.setAttribute('role', 'status'); el.textContent = text;
    document.body.append(el);
    setTimeout(() => el.remove(), 4000);
  }
  // In demo, la prima volta che si "salva" qualcosa in ogni area, si ricorda che è solo una prova.
  const told = new Set();
  const demoNote = (area, text) => { if (kind==='public' && !told.has(area)) { told.add(area); toast(text); } };

  function sheet() {
    if(ui.sheet?.player){
      const player=findPlayer(ui.matchup,ui.sheet.player,ui.sheet.side);
      return player?`<dialog class="v2-sheet fanta-sheet live-player-sheet" aria-labelledby="fanta-sheet-title"><div class="v2-sheet-handle" aria-hidden="true"></div>${renderPlayerSheet(player,{official:ui.matchup.official})}</dialog>`:'';
    }
    if (ui.sheet === 'demo') return `<div class="v2-sheet-backdrop" data-action="close-sheet"></div>
      <div class="v2-sheet fanta-sheet" role="dialog" aria-modal="true" aria-labelledby="fanta-sheet-title"><div class="v2-sheet-handle"></div>${kind==='pilot'||league()?.kind==='pilot'?renderPilotInfo():renderDemoInfo()}</div>`;
    if(ui.sheet?.startBidding)return `<div class="v2-sheet-backdrop" data-action="close-sheet"></div><div class="v2-sheet fanta-sheet" role="dialog" aria-modal="true" aria-labelledby="fanta-sheet-title">${renderMarketConfirm('Iniziamo gli acquisti?','La fase svincoli verrà chiusa. Dopo non sarà più possibile annullare uno svincolo.','data-releases-confirm')}</div>`;
    if(ui.sheet?.auctionExit||ui.sheet?.auctionClose){
      const exit=ui.sheet.auctionExit;
      return `<div class="v2-sheet-backdrop" data-action="close-sheet"></div><div class="v2-sheet fanta-sheet" role="dialog" aria-modal="true" aria-labelledby="fanta-sheet-title">${renderMarketConfirm(exit?'Vuoi uscire dalla sala?':'Chiudi l’asta per tutti?',exit?'L’asta continua. Puoi rientrare da Oggi.':'La sala verrà chiusa per tutti i partecipanti.',exit?'data-auction-exit-confirm':'data-auction-close-confirm')}</div>`;
    }
    if(ui.sheet?.pilotConfirm)return renderPilotConfirm(ui.pilot,ui.sheet.pilotConfirm);
    if (ui.sheet?.mconfirm) return ui.asta.data ? renderAssignConfirm(ui.asta.data, ui.sheet.mconfirm, Number(ui.asta.mprice)) : '';
    let body = '';
    if (ui.sheet?.asta) body = ui.asta.players && ui.asta.data ? renderListoneSheet(ui.asta.players, ui.asta.data, ui.asta) : `<div class="fanta-ps-head"><h2 id="fanta-sheet-title">Listone</h2><button type="button" class="fanta-close" data-action="close-sheet" aria-label="Chiudi">×</button></div>${ui.sheet.error?`<p role="alert">${esc(ui.sheet.error)}</p><button type="button" class="secondary" data-asta-listone="1">Riprova</button>`:'<div class="fanta-loading" role="status">Carichiamo il listone…</div>'}`;
    else if(ui.sheet?.roster)body=ui.sheet.data?renderTeamRoster(ui.sheet.data):`<button type="button" class="fanta-close" data-action="close-sheet" aria-label="Chiudi">×</button><p role="status">${esc(ui.sheet.error||'Carichiamo la rosa…')}</p>`;
    else if (ui.sheet?.pick && ui.squadra.draft) body = renderPickSheet(ui.squadra, ui.sheet.pick,!!ui.sheet.guided);
    else if (ui.sheet?.bench && ui.squadra.draft) body = renderBenchSheet(ui.squadra);
    if (!body) return '';
    return `<div class="v2-sheet-backdrop" data-action="close-sheet"></div>
      <div class="v2-sheet fanta-sheet" role="dialog" aria-modal="true" aria-labelledby="fanta-sheet-title">
        <div class="v2-sheet-handle"></div>${body}
      </div>`;
  }

  // ----- Squadra -----
  let teamRequest=0;
  async function loadTeam({keepView=false}={}) {
    const sq=ui.squadra,id=league()?.id,competition=ui.competitionId,revision=++teamRequest;
    const stale=()=>destroyed||suspended||league()?.id!==id||competition!==ui.competitionId||revision!==teamRequest;
    const previous=sq.data;if(!keepView)sq.data = null; render();
    try {
      const data=await api.team(id);
      if(stale())return;
      const changed=previous?.team.id!==data.team.id||previous?.round.number!==data.round.number;
      const keepDraft=keepView&&sq.dirty&&!changed&&!data.round.locked;
      if(changed)sq.benchFlipped=false;
      if(ui.studio&&(changed||data.round.locked))closeLineupStudio();
      sq.data = data;sq.loadedAt=Date.now();
      if(!keepDraft)setDraft(draftFrom(data.lineup || { formation: data.previous?.formation || '4-4-2' }, data.roster), { keepMoved: false });
    } catch {
      if(stale())return;
      if(keepView&&sq.data)sq.error='Aggiornamento non disponibile. La tua bozza è conservata.';else ui.error = 'Non riusciamo a leggere la tua squadra.';
    }
    render();
  }

  function setDraft(draft, { keepMoved = false } = {}) {
    const sq = ui.squadra;
    if(ui.studio)draft=studioDraft(draft,sq.data.roster);
    const addedBench=ui.studio&&sq.draft?draft.bench.filter(id=>!sq.draft.bench.includes(id)):[];
    sq.benchReveal=addedBench.length===1?addedBench[0]:null;
    sq.draft = draft;
    sq.dirty = sq.data.lineup ? !sameLineup(draft, sq.data.lineup) : lineupOf(draft).starters.length + draft.bench.length > 0;
    sq.error = null;
    if (!keepMoved) { sq.moved = null; sq.promoted = null; }
  }

  async function openHomeLineup(expectedRound){
    if(openingHomeLineup||ui.squadra.saving)return;
    const id=league()?.id,tab=ui.tab;openingHomeLineup=true;render();
    try{
      api.invalidateReads?.();
      let data=await api.team(id);
      if((expectedRound&&data.round.number!==expectedRound)||(ui.home?.nextLineup&&data.round.number!==ui.home.nextLineup.round)||data.round.locked&&(ui.home?.nextLineup||['da-schierare','schierata'].includes(ui.home?.round?.state))){api.invalidateReads?.();data=await api.team(id);}
      if(destroyed||suspended||league()?.id!==id||ui.tab!==tab)return;
      if(expectedRound&&data.round.number!==expectedRound)throw Error('La formazione di questa giornata non è più modificabile.');
      if(data.round.locked)throw Error('La formazione non è ancora aperta per la prossima giornata.');
      const keepDraft=ui.squadra.dirty&&ui.squadra.data?.team.id===data.team.id&&ui.squadra.data?.round.number===data.round.number;
      ui.squadra.data=data;ui.squadra.loadedAt=Date.now();
      if(!keepDraft)setDraft(draftFrom(data.lineup||{formation:data.previous?.formation||'4-4-2'},data.roster),{keepMoved:false});
      ui.sheet=null;ui.studio={role:'tutti',slot:null};setDraft(ui.squadra.draft);
    }catch(error){if(!destroyed&&!suspended)toast(error.message);}
    finally{openingHomeLineup=false;if(!destroyed&&!suspended)render();}
  }

  function closeLineupStudio(){
    ui.studio=null;
    if(readAppRoute()?.section==='studio')writeAppRoute({mode:'fanta',page:'squadra',section:'formazione',league:league()?.id,competition:ui.competitionId},{replace:true});
  }
  async function saveLineup() {
    const sq = ui.squadra;
    if (sq.data?.round.locked || sq.saving || missingOf(sq.draft) || !sq.dirty) return;
    const id=league()?.id,round=sq.data.round.number,submitted=lineupOf(sq.draft);sq.saving=true;
    for(const button of new Set([...root.querySelectorAll('[data-lineup="save"]'),...document.querySelectorAll('.fs [data-lineup="save"]')])){button.disabled=true;button.setAttribute('aria-busy','true');button.classList.add('is-busy');button.textContent='Salvataggio…';}
    try {
      const saved=await api.saveLineup(id,round,submitted);if(destroyed||league()?.id!==id||sq.data?.round.number!==round)return;sq.data.lineup=saved;toast('Formazione salvata ✓');
      sq.dirty = false; sq.moved = null; sq.promoted = null;
      demoNote('lineup', 'Formazione salvata per prova: in demo resta solo su questo schermo.');
      if(ui.home?.nextLineup?.round===round)ui.home={...ui.home,nextLineup:{...ui.home.nextLineup,savedAt:saved.savedAt||new Date().toISOString()}};
      else if(ui.home?.round?.number===round)ui.home={...ui.home,lineup:{...ui.home.lineup,status:'saved',savedAt:saved.savedAt||new Date().toISOString()}};
      ui.round = null;
      api.home(id).then(h=>{if(!destroyed&&league()?.id===id){ui.home=h;if(!suspended&&ui.tab==='oggi')render();}}).catch(() => {});
    } catch (e) {
      sq.error = 'Formazione non salvata: ' + e.message;
    } finally{sq.saving=false;if(!destroyed&&!suspended)render();}
  }

  const teamSections=['formazione','rosa','calendario'];
  function switchTeamSection(section,swipe=false){
    const sq=ui.squadra,step=teamSections.indexOf(section)-teamSections.indexOf(sq.sub);
    if(!step||!teamSections.includes(section))return;
    sq.sub=section;
    sq.calendarRange=undefined;
    writeAppRoute({mode:'fanta',page:'squadra',section,league:league()?.id});
    const squadra=root.querySelector('.fanta-squadra'),track=squadra?.querySelector('[data-os-content]');
    if(!track){render();return;}
    const template=document.createElement('template');
    template.innerHTML=renderSquadra(sq);
    const next=template.content.querySelector('[data-os-content]');
    const show=()=>{
      track.replaceWith(next);
      squadra.querySelectorAll('[data-sq-sub]').forEach(button=>{
        const active=button.dataset.sqSub===section;
        button.classList.toggle('is-active',active);
        button.setAttribute('aria-selected',String(active));
      });
      bindStyledSelects(next);
      return next;
    };
    if(swipe){animatePaneChange(track,Math.sign(step),show);return;}
    show();
    if(!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      next.animate?.([{transform:`translateX(${Math.sign(step)*24}px)`,opacity:.7},{transform:'none',opacity:1}],{duration:170,easing:'ease-out'});
    }
  }
  function handleSquadra(d, event) {
    const sq = ui.squadra, data = sq.data;
    if (!data) return false;
    if (d.pitchFlip) {sq.benchFlipped=!sq.benchFlipped;setPitchFlip(event.target.closest('[data-pitch-flip]'),sq.benchFlipped);return true;}
    if(d.sqSub){switchTeamSection(d.sqSub);return true;}
    if(d.sqRosterRole||'sqRosterSort' in d){
      if(d.sqRosterRole)sq.rosterRole=d.sqRosterRole;
      else sq.rosterSort=sq.rosterSort==='desc'?'asc':sq.rosterSort==='asc'?null:'desc';
      const browser=root.querySelector('.fanta-roster-browser');
      patchRegion(browser,renderRosterTab(data,sq));
      browser.querySelector('.fanta-roster-scroll').scrollTop=0;
      return true;
    }
    if ('sqCalendarMore' in d || 'sqCalendarPrevious' in d) {
      const visible=new Set([...root.querySelectorAll('.fanta-team-calendar [data-go="giornata"]')].map(row=>row.dataset.mu));
      const direction='sqCalendarPrevious' in d?'earlier':'later';
      const range=sq.calendarRange??{};
      sq.calendarRange={...range,[direction]:(range[direction]||0)+TEAM_CALENDAR_PAGE};
      render();
      requestAnimationFrame(()=>{
        const first=[...root.querySelectorAll('.fanta-team-calendar [data-go="giornata"]')].find(row=>!visible.has(row.dataset.mu));
        first?.focus({preventScroll:true});first?.scrollIntoView?.({block:'nearest',inline:'nearest'});
      });
      return true;
    }
    if (d.sqFilter) { sq.filter = d.sqFilter; render(); return true; }
    if(d.studio==='open'){if(!data.round.locked&&!sq.saving&&!sq.openingStudio){sq.openingStudio=true;void(async()=>{try{if(Date.now()-(sq.loadedAt||0)>60000)await loadTeam({keepView:true});if(!destroyed&&!suspended&&!sq.data?.round.locked){ui.studio={role:'tutti',slot:null};setDraft(sq.draft);}}finally{sq.openingStudio=false;if(!destroyed&&!suspended)render();}})();}return true;}
    if(d.studio==='close'){closeLineupStudio();render();return true;}
    if(!ui.studio)return false;
    if(d.stBenchPanel){
      ui.studio.benchOpen=d.stBenchPanel==='open';
      const studio=document.querySelector('.fs [data-st-face]')?.closest('.fs');
      if(!ui.studio.benchOpen&&ui.studio.slot){ui.studio.slot=null;renderSheet();}
      else if(studio){flipStudio(studio,ui.studio.benchOpen);lastSheetHtml=null;}
      document.querySelector('.fs-flip-button[data-st-bench-panel="'+(ui.studio.benchOpen?'close':'open')+'"]')?.focus({preventScroll:true});
      return true;
    }
    if(sq.saving)return !!(d.lineup||d.pick||d.pickRole||d.benchPick||d.formation||d.stPlayer||d.stSlot||d.stRole||d.stClear||d.benchRemove);
    if(data.round.locked)return false;
    if(d.stBench){
      const player=data.roster.find(p=>p.id===d.stBench),slot=ui.studio?.slot;
      if(player&&slot&&slot[0]===player.role){setDraft(assign(sq.draft,slot,player.id));ui.studio.slot=null;}
      else ui.studio={...ui.studio,role:'panchina',slot:null,benchFocus:d.stBench,benchOpen:true};
      render();return true;
    }
    if(d.stRole){ui.studio={...ui.studio,role:d.stRole,slot:null,benchOpen:true};render();return true;}
    if(d.stSlot){
      const player=sq.draft.slots[d.stSlot];
      const tap=player&&d.dragId===player&&(event.detail>0||event.pointerType==='touch');
      const previous=lastStudioTap;
      lastStudioTap=tap?{slot:d.stSlot,player,time:event.timeStamp}:null;
      // The first tap redraws the button, so a native dblclick may never fire.
      if(tap&&previous?.slot===d.stSlot&&previous.player===player&&event.timeStamp-previous.time<=350){
        lastStudioTap=null;
        return handleSquadra({stClear:d.stSlot},event);
      }
      const slot=ui.studio.slot===d.stSlot?null:d.stSlot;
      ui.studio={...ui.studio,slot,role:slot?slot[0]:ui.studio.role||'tutti',benchOpen:!!slot};
      render();return true;
    }
    if(d.stPlayer){
      const {slot}=ui.studio,wasIncomplete=missingOf(sq.draft)>0;
      setDraft(studioTap(sq.draft,data.roster,d.stPlayer,slot,data.rules.benchMax));
      ui.studio.slot=null;
      if(slot&&sq.draft.slots[slot]===d.stPlayer)ui.studio.benchOpen=false;
      if(wasIncomplete&&!missingOf(sq.draft))ui.studio.role='tutti';
      render();return true;
    }
    if(d.stClear){setDraft(unassign(sq.draft,d.stClear));ui.studio.slot=null;ui.studio.benchOpen=false;render();return true;}
    if(d.lineup==='restore'){if(data.lineup){setDraft(draftFrom(data.lineup,data.roster));ui.sheet=null;ui.studio={role:'tutti',slot:null,benchOpen:false};render();}return true;}
    if(d.lineup==='best'){setDraft(bestLineup(sq.draft,data.roster,data.rules.benchMax));ui.studio={role:'tutti',slot:null,benchOpen:false};render();return true;}
    if(d.lineup==='guided'){const next=nextEmptySlot(sq.draft);ui.sheet=next?{pick:next,guided:true}:{bench:true};renderSheet();return true;}
    if (d.formation) {
      const { draft, moved, promoted } = withFormation(sq.draft, d.formation, data.roster, data.rules.benchMax);
      setDraft(draft);ui.studio.slot=null; sq.moved = moved.length ? moved : null; sq.promoted = promoted.length ? promoted : null; render(); return true;
    }
    if (d.slot) { if (!data.round.locked) { ui.sheet = { pick: d.slot }; renderSheet(); } return true; }
    if(d.pickRole){const slots=Object.keys(sq.draft.slots).filter(s=>s[0]===d.pickRole),slot=slots.find(s=>!sq.draft.slots[s])||slots[0];if(slot)ui.sheet={pick:slot,guided:true};renderSheet();return true;}
    if (d.pick) {const guided=ui.sheet?.guided,slot=ui.sheet.pick;setDraft(assign(sq.draft,slot,d.pick));const next=Object.keys(sq.draft.slots).find(s=>s[0]===slot[0]&&!sq.draft.slots[s]);ui.sheet=guided?{pick:next||slot,guided:true}:null;render();return true;}
    if (d.unpick) { setDraft(unassign(sq.draft, ui.sheet.pick)); ui.sheet = null; render(); return true; }
    if (d.listAdd) {
      const next = quickAdd(sq.draft, data.roster, d.listAdd, data.rules.benchMax);
      if (next) { setDraft(next); render(); }
      return true;
    }
    if (d.benchAdd) { ui.sheet = { bench: true }; renderSheet(); return true; }
    if (d.benchPick) {if(!sq.draft.bench.includes(d.benchPick)&&!Object.values(sq.draft.slots).includes(d.benchPick)){setDraft(benchAdd(sq.draft,d.benchPick));}ui.sheet={bench:true};render();return true;}
    if (d.benchRemove) { setDraft(benchRemove(sq.draft, d.benchRemove)); render(); return true; }
    if (d.lineup === 'save') { saveLineup(); return true; }
    if (d.lineup === 'repeat' && data.previous) { setDraft(draftFrom(data.previous, data.roster)); render(); return true; }
    if (d.lineup === 'bench-all') { setDraft(benchAll(sq.draft, data.roster,data.rules.benchMax)); render(); return true; }
    if(d.lineup==='clear-bench'){setDraft({...sq.draft,bench:[]});if(ui.studio)ui.studio.slot=null;render();return true;}
    if (d.lineup === 'clear') { setDraft(draftFrom({ formation: sq.draft.formation }, data.roster));ui.studio={role:'tutti',slot:null,benchOpen:false};render(); return true; }
    return false;
  }

  const TAB_OF = { solleciti:'oggi',formazione: 'squadra', asta:'lega',scambi:'lega',partecipanti:'lega',regolamento:'lega',competizioni:'lega',giornata:'oggi' };

  function bindLiveStudio(railLeft=null) {
    const studio=root.querySelector('.fanta-live-studio'),slides=studio?.querySelector('.pitch-slides');
    if(!studio||slides&&studio._liveSlides===slides)return;
    if(!studio._pullDownBound){bindPullDown(studio,closeLiveStudio);studio._pullDownBound=true;}
    const rail=studio.querySelector('.fanta-mu-rail'),active=rail?.querySelector('.fanta-mu.is-active');
    if(railLeft!==null&&rail)rail.scrollLeft=railLeft;
    if(active&&rail.getBoundingClientRect){
      const visible=rail.getBoundingClientRect(),tile=active.getBoundingClientRect();
      if(tile.left<visible.left)rail.scrollLeft+=tile.left-visible.left;
      else if(tile.right>visible.right)rail.scrollLeft+=tile.right-visible.right;
    }
    if(!slides)return;
    studio._liveSlides=slides;
    studio._pitchPage=ui.side==='away'?1:0;
    studio._pitchFlips=ui.liveFlips;
    bindLineupPitch(studio,{autoHeight:false,onPage:(_,index)=>{ui.side=index===1?'away':'home';}});
  }

  function homeSlip(){
    const context=slipContext();
    return playableFantaSlip(slips.context(context),context.enabled);
  }
  function homeBalances(){
    const data=slips.context(slipContext()),member=data.league?.members?.find(item=>item.uid===data.uid);
    return {slip:member?.fantasyWallets?.[data.league?.fantasyWalletScopes?.[data.round?.competitionKey]]?.credits??member?.fantasyWallet?.credits,
     auction:ui.asta.data?.teams?.find(item=>item.team.id===ui.home?.me.teamId)?.credits??ui.home?.auction?.credits};
  }

  function resetCalendar() {
    ui.lega.openRound=null;
    ui.lega.calendarScroll=null;
  }

  function restoreCalendarScroll() {
    restoreRoundCalendarScroll(root.querySelector('.fanta-calendar-scroll'),ui.lega);
  }

  function refreshRosterEditor(){
    const track=root.querySelector('.roster-editor');if(!track)return;
    const template=root.ownerDocument.createElement('template');template.innerHTML=rosterEditor.page();
    const next=template.content.querySelector('.roster-editor');if(!next)return;
    const heading=root.querySelector('.roster-editor-heading h1');
    const text=template.content.querySelector('.roster-editor-heading h1').textContent;
    if(heading.textContent!==text)root.querySelector('.roster-editor-heading').replaceWith(template.content.querySelector('.roster-editor-heading'));
    const focused=root.ownerDocument.activeElement?.dataset;
    const scroll=track.scrollTop;track.replaceChildren(...next.childNodes);track.scrollTop=scroll;
    if(focused?.rosterPlayer)[...track.querySelectorAll('[data-roster-player]')].find(button=>button.dataset.rosterPlayer===focused.rosterPlayer&&(button.dataset.rosterEdit===focused.rosterEdit||button.dataset.rosterEdit==='undo'))?.focus({preventScroll:true});
    rosterEditor.sync();
  }

  function render() {
    if(destroyed)return;
    if(ui.tab==='io'){ui.tab='impostazioni';ui.presidentGroup='account';}
    const settingsOpen=['presidente','impostazioni'].includes(ui.tab)?[...root.querySelectorAll('.president-panel details')].map(d=>[d.dataset.presidentSection||d.querySelector('summary')?.textContent,d.open]):[];
    document.body.dataset.gameMode='fanta';
    document.body.classList.toggle('fanta-auction-page',ui.tab==='asta');
    applyLeagueTheme(currentIdentity(),'fanta');
    closeStyledSelect();
    const active = document.activeElement, focusId = root.contains(active) && active.id, sel = focusId && active.selectionStart;
    const paneScroll=[...root.querySelectorAll('.auction-pane')].map(el=>el.scrollTop);
    const slipList=root.querySelector('.fanta-native-slips .ticket-matches');
    const slipRound=slipList?.closest('[data-slip-round]')?.dataset.slipRound,slipScroll=slipList?.scrollTop;
    const roster=root.querySelector('.fanta-roster-browser'),rosterScroll=roster?.querySelector('.fanta-roster-scroll').scrollTop;
    const wizardScroll=root.querySelector('.auction-wizard-fields')?.scrollTop;
    const oldStudio=root.querySelector('.fanta-live-studio'),railLeft=oldStudio?.querySelector('.fanta-mu-rail')?.scrollLeft??null;
    oldStudio?._pitchCleanup?.();
    const paused=fantaPaused()&&ui.tab!=='impostazioni';
    const mainHtml=`<main class="fanta-main"${(paused||['oggi','scambi','presidente','solleciti'].includes(ui.tab)||ui.adminTool)?' data-os-flow':''}>${
      paused?'<section class="fanta-block"><h1>Il Fanta è in pausa</h1><p>Il presidente ha disattivato il Fanta per questa lega.</p></section>':
      (['asta','giornata','impostazioni','presidente','scambi','lega','partecipanti','regolamento','competizioni','solleciti'].includes(ui.tab)?'':competitionSwitcher(ui.home?.competitions||ui.lega.data?.competitions,ui.home?.competition?.id||ui.lega.data?.competition?.id))+page()}</main>`;
    const offer=ui.tab==='asta'&&!ui.asta.wizard&&root.querySelector('[data-bid-form]');
    const lot=ui.asta.data?.lot;
    if(offer&&lot?.id===offer.dataset.lot&&bidState(ui.asta.data).can){
      // Keep the native slider alive while a pass or a counteroffer arrives.
      patchRegion(root.querySelector('main.fanta-main'),mainHtml);
      const input=root.querySelector('[data-auction-bid-range]'),st=bidState(ui.asta.data);
      input.setAttribute('min',String(st.min));input.setAttribute('max',String(st.max));input.disabled=!!ui.asta.bidPending||st.min===st.max;
      syncOffer(input,ui.asta.amount);
    }else root.innerHTML = `${topBar({mode:ui.mode,league:ui.mode==='fanta'?currentIdentity():null})}${demoBar()}
      ${mainHtml}
      ${ui.mode === 'fanta'&&!ui.choiceLeagueId&&ui.leagues.length ? tabBar(FANTA_TABS.some(([id]) => id === ui.tab) ? ui.tab : (['impostazioni','presidente'].includes(ui.tab)?'lega':TAB_OF[ui.tab] || 'oggi'),{hasTrades:!!api.trades}) : ''}`;
    const workspace=root.querySelector('[data-league-workspace]');
    leagueWorkspaceView=workspace?bindLeagueWorkspace(workspace,{initial:demo?demoWorkspace():ui.tab==='lega'?fantaLeagueFallback(ui.lega.data,linkedBar(),viewerId):null,load:demo?null:slipServices?.league?.load,
     remove:payload=>payload.bar?slipServices.league.remove(payload):api.removeMember(payload.id,payload.uid),onRemoved:slipServices?.league?.onRemoved,onPaint:()=>trades.attach()}):null;
    if(['presidente','impostazioni'].includes(ui.tab)){
      for(const d of root.querySelectorAll('.president-panel details')){
        if(ui.presidentGroup&&d.dataset.presidentSection===ui.presidentGroup)continue;
        const saved=settingsOpen.find(([key])=>key===(d.dataset.presidentSection||d.querySelector('summary')?.textContent));
        if(saved)d.open=saved[1];
      }
      if(root.querySelector('.president-panel'))ui.presidentGroup=null;
    }
    retainAppHeader(root);
    bindLeagueGameAccess(root.querySelector('[data-league-game-access]'),async settings=>{
      if(!inPresidentTool('schedine-fanta'))return;
      const bar=ownsLinkedBar()?linkedBar():null,id=league().id;
      if(bar&&slipServices?.league?.saveGameAccess){await slipServices.league.saveGameAccess(bar,settings);return;}
      if(demo&&settings.key==='fantaSlipsEnabled'){await api.setSlips(id,settings.enabled);applyGameAccess(settings,id);return;}
      if(demo){applyGameAccess(settings,id);return;}
      const result=await api.saveGameAccess(id,settings);
      applyGameAccess({key:settings.key,enabled:result.enabled},id);
    },toast);
    if(api.sendSubmissionReminder)bindPresidentReminders(root.querySelector('.president-reminders'),api.sendSubmissionReminder);
    const identityForm=root.querySelector('#branding-form');
    if(identityForm)bindLeagueIdentityForm(identityForm,async branding=>{
      const id=league().id,saved=await api.saveLeagueIdentity(id,branding),entry=ui.leagues.find(l=>l.id===id);
      if(entry)Object.assign(entry,saved);
      if(league()?.id===id)repaintIdentity();
    });
    paintAuctionBadges();
    trades.attach();
    placeAppFooter(root);
    restoreCalendarScroll();
    if(ui.tab==='oggi')hydrateHomeStories();
    const squadra=root.querySelector('.fanta-squadra');
    if(squadra){
      const move=step=>{const next=teamSections[teamSections.indexOf(ui.squadra.sub)+step];if(next)switchTeamSection(next,true);};
      bindSwipeBack(squadra,()=>move(1),'left');
      bindSwipeBack(squadra,()=>move(-1));
    }
    bindScreenBack(root.querySelector('main.fanta-main'));
    if(ui.tab==='asta'){
      showAuctionPanel(ui.asta.panel||0);
      root.querySelectorAll('.auction-pane').forEach((el,i)=>{el.scrollTop=paneScroll[i]||0;});
      const fields=root.querySelector('.auction-wizard-fields');if(fields&&wizardScroll&&ui.asta.keepWizardScroll)fields.scrollTop=wizardScroll;
      ui.asta.keepWizardScroll=true;
    }
    document.dispatchEvent(new window.CustomEvent('quasi:chat-context',{detail:{league:league()?.id}}));
    if(ui.tab==='schedine')slips.bind(root,slipContext());
    if(ui.tab==='giornata')bindLiveStudio(railLeft);
    if (focusId) {
      const el = document.getElementById(focusId);
      // Cursore dove l'utente stava scrivendo (in fondo se il campo non lo dice), così si scrive da sinistra a destra.
      if (el && !el.disabled) { el.focus(); try { const at = sel ?? el.value.length; el.setSelectionRange(at, at); } catch {} }
    }
    // Asta dal vivo: il cursore va da solo dove serve (prezzo dopo aver messo il giocatore sul tavolo, ricerca dopo l'assegnazione).
    if (ui.asta.focus) { document.getElementById(ui.asta.focus)?.focus(); ui.asta.focus = null; }
    bindAppInvites(root);
    if(ui.tab==='impostazioni')slipServices?.account?.bind?.(()=>render(),barLeagues.find(b=>b.nativeFantaLink?.leagueId===league()?.id));
    renderSheet();
    bindStyledSelects(root);
    if(ui.tab==='schedine'&&slipScroll){
      const ticket=root.querySelector('.fanta-native-slips .bar-ticket');
      if(ticket?.dataset.slipRound===slipRound)ticket.querySelector('.ticket-matches').scrollTop=slipScroll;
    }
    if(ui.tab==='squadra'&&rosterScroll){
      const current=root.querySelector('.fanta-roster-browser');
      if(current?.dataset.rosterTeam===roster.dataset.rosterTeam)current.querySelector('.fanta-roster-scroll').scrollTop=rosterScroll;
    }
    rosterEditor.sync();
    if (ui.tab === 'asta') {tickAuction(root, auctionStream?.offset()??ui.asta.offset,auctionSound.alert);showAuctionConnection();}
  }

  function showAuctionPanel(index,{scroll=true}={}){
    const panels=root.querySelector('[data-auction-panels]');if(!panels||!Number.isInteger(index)||index<0||index>=panels.children.length)return;
    ui.asta.panel=index;
    if(scroll)panels.scrollLeft=panels.clientWidth*index;
    root.querySelectorAll('[data-auction-panel]').forEach(button=>{const active=Number(button.dataset.auctionPanel)===index;button.classList.toggle('is-active',active);button.setAttribute('aria-pressed',String(active));});
    panels.querySelectorAll('.auction-pane').forEach((pane,i)=>{pane.inert=i!==index;});
  }
  on(root,'click',e=>{
    const button=e.target.closest('[data-bar-story]');if(!button||ui.tab!=='oggi')return;
    openHomeStory(button,{uid:viewerId,mode:'fanta',onAction:action=>openTab(action.homeAction,action.round||undefined,action.mu||undefined)});
  });
  on(root,'scroll',e=>{const el=e.target;if(el.matches?.('[data-auction-panels]')&&el.clientWidth)showAuctionPanel(Math.round(el.scrollLeft/el.clientWidth),{scroll:false});},{capture:true});

  // In sala Socket.IO consegna gli aggiornamenti. La lettura HTTP recupera una connessione interrotta.
  let astaTimer = null, astaTicker = null, auctionPolling=false,auctionStream=null;
  function startAuction() {
    stopAuction();
    void auctionStream?.check();
    if(auctionStream?.ready(league()?.id)){const latest=auctionStream.last();ui.asta.data=null;applyAuction(latest,{clockOffset:auctionStream.offset()});}else pollAuction();
    astaTimer = setInterval(pollAuction, 1000);
    astaTicker = setInterval(() => tickAuction(document, auctionStream?.offset()??ui.asta.offset,auctionSound.alert), 200);
  }
  function stopAuction() { clearInterval(astaTimer); clearInterval(astaTicker); astaTimer = astaTicker = null; }

  function showAuctionConnection(){
    const note=root.querySelector('[data-auction-connection]');if(!note)return;
    note.textContent=ui.asta.syncError?'Connessione in ritardo…':auctionStream?.ready(league()?.id)?'● Sincronizzata':ui.asta.lastSync?'● Collegata':'Collegamento…';note.classList.toggle('is-alert',!!ui.asta.syncError);
    if(note.classList.contains('auction-compact-connection'))note.hidden=!ui.asta.syncError;
  }
  function syncReleaseDraft(a){
    const s=ui.asta,id=league()?.id;
    if(a.status!=='running'||a.phase!=='releases'||!a.isAdmin){s.releaseDraft=null;return;}
    if(s.releaseDraft?.batchId!==a.releaseBatchId||s.releaseDraft?.leagueId!==id){
      s.releaseDraft={leagueId:id,batchId:a.releaseBatchId,teamId:a.me,entries:new Map()};
    }
    const draft=s.releaseDraft;
    if(draft.requestId&&a.releases?.some(r=>r.batch===draft.batchId&&r.requestId===draft.requestId)){
      draft.entries.clear();draft.requestId=null;draft.error=null;draft.saved=true;
    }
    if(draft.busy||!draft.entries.size)return;
    const available=new Map(a.teams.flatMap(t=>(t.releaseRoster||[]).map(p=>[p.id,t.team.id])));
    for(const [playerId,entry] of draft.entries){
      if(available.get(playerId)===entry.teamId)continue;
      draft.entries.delete(playerId);draft.requestId=null;draft.error='La rosa è cambiata. Controlla gli svincoli ancora selezionati.';
    }
  }
  function applyAuction(a,{requestStartedAt,clockOffset}={}) {
    const s = ui.asta;
    observeCompetitionActivation(a);
    if(s.data&&a.version<s.data.version)return; // An older poll must not undo a completed command.
    const changedVersion = !s.data || s.data.version !== a.version;
    s.offset = Number.isFinite(clockOffset)?clockOffset:auctionClockOffset(a.serverTime,requestStartedAt);
    if (!changedVersion) return;
    if(s.data&&a.lot?.leader&&(a.lot.id!==s.data.lot?.id||a.lot.bid!==s.data.lot?.bid||a.lot.leader!==s.data.lot?.leader)){
      const sameLot=s.data.lot?.id===a.lot.id,now=Date.now();
      s.outbid=sameLot&&a.lot.leader!==a.me&&(s.data.lot.leader===a.me||s.outbid&&s.offerUntil>now);
      s.offerUntil=now+(s.outbid?1900:900);
      if(ui.tab==='asta')auctionSound.offer();
    }
    if (s.data?.lot?.id !== a.lot?.id) { s.amount = null; s.error = null; } // nuovo giocatore in tavola
    if (s.data?.table?.id !== a.table?.id) { s.mprice = ''; s.error = null; } // dal vivo: nuovo giocatore sul tavolo
    const reloadListone = a.status==='running'&&a.phase!=='releases' && a.mode === 'manual' && a.isAdmin && (!s.players || s.data?.phase!==a.phase || s.data?.log?.[0]?.id !== a.log[0]?.id || s.data?.log?.length !== a.log.length);
    syncReleaseDraft(a);
    if(ui.sheet?.startBidding&&(a.status!=='running'||a.phase!=='releases'))ui.sheet=null;
    s.data = a;ui.lega.data=null;api.invalidateReads?.();
    if(ui.home?.auction){Object.assign(ui.home.auction,{status:a.status,mode:a.mode,startsAt:a.startsAt,title:auctionTitles[a.type]});const budget=a.teams.find(t=>t.team.id===a.me);if(budget)Object.assign(ui.home.auction,{credits:budget.credits,slotsLeft:budget.slotsLeft});}
    if(reloadListone){const id=league()?.id;api.auctionPlayers(id).then(list=>{if(destroyed||league()?.id!==id||s.data?.status!=='running'||s.data?.phase==='releases')return;s.players=list;if(ui.tab==='asta')render();}).catch(()=>{});}
    // Se non tocca più a me chiamare, il listone si chiude da solo.
    if (ui.sheet?.asta && (a.caller !== a.me || a.lot)) { ui.sheet = null; s.picking = null; s.callAmount = null; }
    if (ui.tab === 'asta'&&!s.wizard) render();
  }

  function observeCompetitionActivation(a){
    const comp=a.competition?.status==='active'?a.competition:a.competitionActivation?.status==='active'?a.competitionActivation:null;
    if(!comp||ui.home?.competition?.id!==comp.id||ui.home.competition.status==='active'||ui.activationRefresh===comp.id)return;
    const id=league()?.id;ui.activationRefresh=comp.id;api.invalidateReads?.();
    void api.home(id).then(h=>{if(destroyed||suspended||league()?.id!==id)return;ui.home=h;ui.lega.data=null;if(!ui.squadra.dirty)ui.squadra.data=null;hydrateHomeVotes();if(['oggi','asta'].includes(ui.tab))render();}).catch(()=>{}).finally(()=>{ui.activationRefresh=null;});
  }
  async function pollAuction() {
    if (destroyed||suspended||auctionStream?.ready(league()?.id)||auctionPolling || ui.tab !== 'asta' || ui.mode !== 'fanta' || (document.hidden||navigator.onLine===false)) return;
    auctionPolling=true;const id=league()?.id,startedAt=Date.now();
    try { const data=await api.auction(id);if(!destroyed&&!suspended&&ui.tab==='asta'&&league()?.id===id){ui.asta.lastSync=Date.now();ui.asta.syncError=false;applyAuction(data,{requestStartedAt:startedAt});showAuctionConnection();} } catch {if(!destroyed&&!suspended&&ui.tab==='asta'&&league()?.id===id){ui.asta.syncError=true;showAuctionConnection();}} finally{auctionPolling=false;}
  }

  function syncOffer(input,value){
    const min=Number(input.getAttribute('min')),max=Number(input.getAttribute('max')),amount=bidAmount(value,min,max),form=input.closest('form');
    ui.asta.amount=amount;
    input.value=String(amount);input.style.setProperty('--offer-fill',100*(amount-min)/Math.max(1,max-min)+'%');
    input.setAttribute('aria-valuetext',amount+' crediti');
    form.querySelector('output').textContent=amount+' cr';
    form.querySelector('[data-auction-bid-delta]').textContent='(+'+(amount-Number(form.dataset.best))+')';
    form.querySelector('[data-bid-step="-1"]').disabled=!!ui.asta.bidPending||amount<=min;
    form.querySelector('[data-bid-step="1"]').disabled=!!ui.asta.bidPending||amount>=max;
  }

  async function submitOffer(kind,form){
    const s=ui.asta,lot=s.data?.lot,id=league()?.id;
    if(!lot||s.bidPending||form?.dataset.lot!==lot.id||Number(form.dataset.best)!==lot.bid)return;
    const st=bidState(s.data),amount=Number(form.querySelector('[data-auction-bid-range]').value);
    if(!st.can||kind==='bid'&&(!Number.isInteger(amount)||amount<st.min||amount>st.max))return;
    s.bidPending=kind;s.error=null;render();
    try{
      const requestStartedAt=Date.now();
      const socketBid=kind==='bid'&&s.data.type==='lampo'?auctionStream?.bid(id,lot.id,amount):null;
      const next=await (socketBid||(kind==='bid'?api.bid(id,lot.id,amount):api.pass(id,lot.id)));
      if(destroyed||league()?.id!==id)return;
      s.amount=null;if(next)applyAuction(next,{requestStartedAt,clockOffset:socketBid?auctionStream.offset():null});
      if(kind==='bid')demoNote('auction','In demo giochi contro squadre finte: niente resta salvato.');
    }catch(error){
      if(!destroyed&&league()?.id===id&&s.data?.lot?.id===lot.id)s.error=error.message;
    }finally{
      s.bidPending=null;if(!destroyed&&!suspended&&ui.tab==='asta')render();
    }
  }

  async function openListone() {
    ui.sheet = { asta: true }; ui.asta.picking = null; ui.asta.callAmount = null; ui.asta.error = null;
    renderSheet();
    const id=league()?.id;try{const players=await api.auctionPlayers(id);if(destroyed||league()?.id!==id)return;ui.asta.players=players;if(ui.sheet?.asta)renderSheet();}catch(err){if(!destroyed&&league()?.id===id&&ui.sheet?.asta){ui.sheet={asta:true,error:err.message};renderSheet();}}
  }

  // Azioni del banditore: stessa gestione di errori e aggiornamento.
  function admin(call, focus) {
    const s = ui.asta,id=league()?.id;
    call.then(a => { if(destroyed||league()?.id!==id)return; s.error = null; applyAuction(a); if (focus) s.focus = focus; render(); demoNote('admin', 'In demo sei tu l\'admin: prova pure, niente resta salvato.'); }).catch(e => { if(destroyed||league()?.id!==id)return;s.error = e.message; render(); });
  }

  function handleAsta(d) {
    const s = ui.asta, id = league()?.id;
    if(d.releaseToggle){
      const draft=s.releaseDraft,team=s.data?.teams.find(t=>t.team.id===draft?.teamId)||s.data?.teams[0];
      const player=team?.releaseRoster?.find(p=>p.id===d.releaseToggle);
      if(draft&&!draft.busy&&player){
        if(draft.entries.has(player.id))draft.entries.delete(player.id);
        else draft.entries.set(player.id,{teamId:team.team.id,refund:String(Math.min(1,player.price))});
        draft.requestId=null;draft.error=null;draft.saved=false;render();
        [...root.querySelectorAll('[data-release-toggle]')].find(button=>button.dataset.releaseToggle===player.id)?.focus({preventScroll:true});
      }
      return true;
    }
    if(d.releaseUndo){admin(api.auctionReleaseUndo(id,d.releaseUndo));return true;}
    if(d.releasesDone){ui.sheet={startBidding:true};renderSheet();return true;}
    if(d.releasesConfirm){ui.sheet=null;renderSheet();admin(api.auctionReleasesDone(id));return true;}
    if(d.astaDraw){if(!s.drawing){s.drawing=true;void api.auctionDraw(id).then(a=>{if(!destroyed&&league()?.id===id)applyAuction(a);}).catch(err=>toast(err.message)).finally(()=>{s.drawing=false;});}return true;}
    if(d.astaCancel){const p=s.data?.lot?.player||s.data?.table;if(p){s.mprice='';admin(api.auctionCancelLot(id,s.data?.lot?.id,p.id),'fanta-m-q');}return true;}
    if(d.astaClose){ui.sheet={auctionClose:true};renderSheet();return true;}
    if(d.auctionCloseConfirm&&ui.sheet?.auctionClose){ui.sheet=null;renderSheet();admin(api.auctionClose(id));ui.lega.data=null;return true;}
    if(d.auctionLobbyStart&&!s.startingLobby){
      s.startingLobby=true;render();
      void api.auctionLobbyStart(id).then(a=>{if(!destroyed&&league()?.id===id)applyAuction(a);}).catch(err=>{s.error=err.message;}).finally(()=>{s.startingLobby=false;if(!destroyed&&league()?.id===id)render();});
      return true;
    }
    if (d.astaMode) { admin(api.auctionMode(id, d.astaMode)); return true; }
    if (d.mRole) { s.mrole = d.mRole; render(); return true; }
    if (d.mTable) { admin(api.auctionTable(id, d.mTable), 'fanta-m-price'); return true; }
    if (d.mClear) { admin(s.data?.phase!=='releases'&&s.data?.config?.nomination==='random'?api.auctionCancelLot(id,null,s.data.table?.id):api.auctionTable(id,null), 'fanta-m-q'); return true; }
    // Tap sulla squadra: piccolo pop-up di conferma, poi assegnazione.
    if (d.mTeam) { s.error = null; ui.sheet = { mconfirm: d.mTeam }; renderSheet(); return true; }
    if (d.mConfirm) {
      const p = s.data?.table;
      ui.sheet = null; renderSheet();
      if (p) admin(api.assign(id, p.id, d.mConfirm, Number(s.mprice)), 'fanta-m-q');
      return true;
    }
    if (d.mUndo) { admin(api.undoSale(id, d.mUndo)); return true; }
    if (d.bidStep!==undefined) {const input=root.querySelector('[data-auction-bid-range]');if(input)syncOffer(input,Number(input.value)+Number(d.bidStep));return true;}
    if (d.astaPass) {void submitOffer('pass',root.querySelector('[data-bid-form]'));return true;}
    if (d.astaListone) { openListone(); return true; }
    if (d.astaRole) { s.role = d.astaRole; renderSheet(); return true; }
    if (d.astaPick) { s.picking = d.astaPick; s.callAmount = null; s.error = null; renderSheet(); document.querySelector('.fanta-sheet')?.scrollTo(0, 0); return true; }
    if (d.astaAmount) { s.callAmount = Number(d.astaAmount); renderSheet(); return true; }
    if (d.astaCall) {
      api.nominate(id, d.astaCall, Number(d.amount))
        .then(a => { if(destroyed||league()?.id!==id)return;ui.sheet = null; s.picking = null; s.callAmount = null; applyAuction(a); render(); })
        .catch(e => { if(destroyed||league()?.id!==id)return;s.error = e.message; renderSheet(); });
      return true;
    }
    return false;
  }

  async function saveReleaseDraft(){
    const draft=ui.asta.releaseDraft;
    if(!draft?.entries.size||draft.busy)return;
    const entries=[...draft.entries].map(([playerId,{teamId,refund}])=>({playerId,teamId,refund:Number(refund)}));
    draft.requestId??=crypto.randomUUID();
    draft.busy=true;draft.error=null;render();
    try{
      const data=await api.auctionReleaseBatch(draft.leagueId,{batchId:draft.batchId,requestId:draft.requestId,entries});
      if(!destroyed&&ui.asta.releaseDraft===draft){draft.entries.clear();draft.requestId=null;draft.saved=true;applyAuction(data);}
    }catch(error){if(!draft.saved)draft.error=error.message;}
    finally{
      draft.busy=false;
      if(!destroyed&&ui.asta.releaseDraft===draft&&ui.tab==='asta')render();
    }
  }
  on(root,'submit', e => {
    if(e.target.matches('[data-release-batch-form]')){e.preventDefault();void saveReleaseDraft();return;}
    if(e.target.matches('[data-league-size-form],[data-competition-create-form],[data-competition-start-form]')){
      e.preventDefault();if(!isPresident()||!['dimensione','crea-competizione','avvia-competizione'].includes(ui.adminTool))return;const form=e.target;if(form.dataset.submitting==='true')return;form.dataset.submitting='true';const p=Object.fromEntries(new FormData(form)),b=form.querySelector('button[type="submit"]');b.disabled=true;
      const action=form.matches('[data-league-size-form]')?api.configureLeague(league()?.id,Number(p.size)):form.matches('[data-competition-create-form]')?api.createCompetition(league()?.id,p):api.startCompetition(league()?.id,{...p,startRound:Number(p.startRound),twice:!!p.twice});
      action.then(async result=>{if(result.status==='draft'){await switchCompetition(result.id);openTab('competizioni',undefined,undefined,true,'avvia-competizione');}else{ui.home=null;await load();await loadLega();}toast('Impostazioni salvate.');}).catch(err=>toast(err.message)).finally(()=>{form.dataset.submitting='false';b.disabled=false;});return;
    }
    if(e.target.matches('[data-team-link-form]')){e.preventDefault();if(!inPresidentTool('associa'))return;const form=e.target,data=new FormData(form),button=form.querySelector('button[type="submit"]');button.disabled=true;
      api.linkTeam(league()?.id,data.get('team'),data.get('username')).then(result=>{ui.lega.linkError=null;toast(result.demo?'Associazione simulata: in demo niente viene salvato.':'Account associato alla squadra.');return loadLega();}).catch(error=>{ui.lega.linkError=error.message;render();});return;
    }
    if(e.target.matches('[data-auction-wizard]')){e.preventDefault();void submitAuctionWizard();return;}
    if (!e.target.matches('[data-bid-form]')) return;
    e.preventDefault();
    void submitOffer('bid',e.target);
  });
  on(root,'input', e => {
    if(ui.asta.wizard&&e.target.closest('[data-auction-wizard]')&&['budget','startsAt'].includes(e.target.name))ui.asta.wizard[e.target.name]=e.target.value;
    const id = e.target.id;
    // Campi numerici: solo cifre (sono di tipo testo perché il cursore resti dove si scrive).
    if (id === 'fanta-m-price') e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
    if (id === 'fanta-a-amount') syncOffer(e.target,Number(e.target.value));
    const refund=e.target.dataset?.releaseRefund,draft=ui.asta.releaseDraft;
    if(refund&&draft?.entries.has(refund)&&!draft.busy){draft.entries.get(refund).refund=e.target.value;draft.requestId=null;return;}
    if (id === 'fanta-m-q') { ui.asta.mq = e.target.value; render(); }
    if (id === 'fanta-m-price') { ui.asta.mprice = e.target.value; render(); }
  });
  on(document.getElementById('v2-sheet-root'),'input', e => {
    if (!e.target.matches('[data-asta-q]')) return;
    ui.asta.query = e.target.value;
    const rows = document.getElementById('fanta-listone-rows');
    if (rows) rows.innerHTML = renderListoneRows(ui.asta.players || [], ui.asta.data, ui.asta);
  });

  let lastSheetHtml=null;
  function renderSheet() {
    if(destroyed)return;
    if(!ui.studio)lastStudioTap=null;
    const sheetRoot = document.getElementById('v2-sheet-root');
    if (!sheetRoot) return;
    if(ui.studio&&studioDrag?.active()&&!ui.squadra.saving&&!ui.squadra.data?.round.locked)return;
    const oldStudio=sheetRoot.querySelector('.fs-flip-stage')?.closest('.fs');
    const wasBench=oldStudio?.classList.contains('is-bench-open');
    const html=ui.studio&&ui.squadra.data?renderStudio(ui.squadra,ui.studio):ui.sheet?sheet():'';
    document.body.classList.toggle('fs-open',!!ui.studio||ui.tab==='giornata'&&!suspended);
    sheetRoot.classList.toggle('auction-overlay',!!html&&ui.tab==='asta');
    if(html&&html===lastSheetHtml&&!sheetRoot.hidden)return; // Preserve typed amounts and selected refunds during polling.
    lastSheetHtml=html;
    const wasOpen = !sheetRoot.hidden, scroll = sheetRoot.querySelector('.fanta-sheet')?.scrollTop;
    studioDrag?.cancel();
    const studioScroll=['.fs-grid','.fs-blist','.fs-tabs','.fs-bench-row','.fs-formations'].map(selector=>{const el=sheetRoot.querySelector(selector);return {selector,left:el?.scrollLeft||0,top:el?.scrollTop||0,list:el?.dataset.stList};});
    sheetRoot.hidden = !html;
    sheetRoot.innerHTML = html;
    if(ui.studio&&wasBench!==undefined&&wasBench!==!!ui.studio.benchOpen)animateStudioFlip(sheetRoot,ui.studio.benchOpen);
    const playerDialog=sheetRoot.querySelector('.live-player-sheet');
    if(playerDialog){
      if(typeof playerDialog.showModal==='function')playerDialog.showModal();
      else playerDialog.setAttribute('open','');
      playerDialog.addEventListener('cancel',event=>{event.preventDefault();closePlayerSheet();});
      playerDialog.addEventListener('click',event=>{
        if(event.target!==playerDialog)return;
        const rect=playerDialog.getBoundingClientRect();
        if(event.clientY<rect.top||event.clientX<rect.left||event.clientX>rect.right)closePlayerSheet();
      });
    }
    paintAuctionBadges(sheetRoot);
    for(const {selector,left,top,list} of studioScroll){const el=sheetRoot.querySelector(selector);if(el&&el.dataset.stList===list){el.scrollLeft=left;el.scrollTop=top;}}
    if(ui.studio){
      const id=ui.squadra.benchReveal||ui.studio.benchFocus;
      if(id){
        for(const row of sheetRoot.querySelectorAll('.fs-grid')){
          const cell=[...row.querySelectorAll('[data-drag-id]')].find(el=>el.dataset.dragId===id);
          if(!cell||!ui.studio.benchOpen||cell.closest('[hidden]'))continue;
          const bounds=row.getBoundingClientRect(),card=cell.closest('.fs-reserve').getBoundingClientRect();
          if(card.top<bounds.top)row.scrollTop+=card.top-bounds.top;else if(card.bottom>bounds.bottom)row.scrollTop+=card.bottom-bounds.bottom;
        }
        ui.squadra.benchReveal=null;ui.studio.benchFocus=null;
      }
    }
    bindStyledSelects(sheetRoot);
    document.body.classList.toggle('fanta-sheet-open', !!html);
    if (!html) return;
    // Aggiornamento live con la scheda già aperta: niente salto in cima, niente cambio di focus.
    if (wasOpen && scroll != null) { const s = sheetRoot.querySelector('.fanta-sheet'); if (s) s.scrollTop = scroll; return; }
    sheetRoot.querySelector('[data-m-confirm], .v2-league-row.is-active, .fanta-close, .v2-league-row')?.focus({preventScroll:true});
  }
  function closePlayerSheet(){
    const origin=ui.sheet?.origin;
    ui.sheet=null;renderSheet();
    origin?.focus({preventScroll:true});
  }
  async function switchCompetition(id){
    if(!id)return;resetCalendar();api.setCompetition?.(id);request++;ui.sheet=null;ui.round=null;ui.matchup=null;ui.matchupId=null;ui.roundNumber=null;ui.squadra.data=null;ui.lega.data=null;ui.home=null;render();
    try{if(api.bootstrap){bootstrap=await api.bootstrap(league()?.id);await load();}else await load();}catch(err){ui.error=err.message;render();}
  }
  async function openRoster(id){
    const opened=ui.sheet={roster:id};renderSheet();
    try{
      const data=await api.team(league()?.id,id);
      if(ui.sheet!==opened)return;
      opened.data=data;
      if(ui.sheet===opened)renderSheet();
    }catch(err){if(ui.sheet===opened){opened.error=err.message;renderSheet();}}
  }
  async function editLogo(){
    const team=ui.home?homeTeam(ui.home):ui.squadra.data?.team;if(!team?.id)return;const id=league()?.id,{openLogoEditor}=await import('./logo-editor.mjs');if(destroyed||league()?.id!==id)return;
    const known=[ui.home,ui.squadra.data].find(data=>data&&Object.hasOwn(data,'teamNameDeadline'));
    let teamNameDeadline=known?.teamNameDeadline;
    if(!known){try{teamNameDeadline=(await api.home(id)).teamNameDeadline;}catch{}}
    if(destroyed||league()?.id!==id)return;
    openLogoEditor({team,teamNameDeadline,onSave:async input=>{
      const result=await api.saveLogo(id,{team:team.id,...input});if(destroyed||league()?.id!==id)return;
      const identity={name:result.name??team.name,branding:result.branding};
      const patch=obj=>{if(!obj||typeof obj!=='object')return;if(obj.id===team.id&&obj.name)Object.assign(obj,identity);for(const value of Object.values(obj))if(value&&typeof value==='object')patch(value);};
      [ui.home,ui.lega.data,ui.squadra.data,ui.round,ui.matchup,ui.asta.data].forEach(patch);
      if(ui.home?.me)Object.assign(ui.home.me,{teamName:identity.name,branding:identity.branding});
      if(league()?.teamId===team.id)league().teamName=identity.name;
      render();toast(input.name?'Identità della squadra salvata.':'Il tuo stemma è pronto.');
    }});
  }
  on(root,'change',e=>{if(e.target.id==='ranking-metric'){ui.lega.metric=e.target.value;render();}if(e.target.matches('[data-competition-switch]'))void switchCompetition(e.target.value);});

  const availabilityRevisions=new Map();
  function changedAvailability(phase){
    const key=league()?.id;
    if(!key||!phase.availabilityRevision)return false;
    const known=availabilityRevisions.get(key);
    availabilityRevisions.set(key,phase.availabilityRevision);
    return known!==phase.availabilityRevision;
  }
  // Lo stesso canale aggiorna voti e risultati del live e l'apertura delle formazioni.
  const sportsStream=createSportsPush({
    context:()=>{if(demo||destroyed||suspended||fantaPaused()||ui.mode!=='fanta')return null;
    if(ui.tab==='squadra'&&ui.squadra.data&&league()&&api.auctionSocket!==false)return {mode:'fanta-lineup',league:league().id,competition:ui.competitionId||ui.home?.competition?.id};
    if(ui.tab==='schedine'){const d=slips.context(slipContext());return d.league?{mode:'bar',league:d.league.id}:null;}if(ui.tab==='oggi'&&ui.home?.round?.state==='in-corso'){
      const matchup=ui.home.match?.id||ui.home.match?.matchupId||(matchStories.key===storyKey()?matchStories.liveMatchup:null);
      if(matchup)return {mode:'fanta',league:league()?.id,competition:ui.home.competition?.id,round:ui.home.round.number,matchup};
    }return ui.tab==='giornata'&&ui.roundNumber&&ui.matchupId&&league()&&!ui.round?.round.official&&ui.round?.round.state!=='archiviata'?{mode:'fanta',league:league().id,competition:ui.competitionId||ui.home?.competition?.id||ui.lega.data?.competition?.id,round:Number(ui.roundNumber),matchup:ui.matchupId}:null;},
    apply:data=>{
      if(destroyed||suspended)return;
      if(data.lineupRound&&ui.tab==='squadra'){
        const round=ui.squadra.data?.round;
        const availabilityChanged=changedAvailability(data.lineupRound);
        if(round&&(round.open&&availabilityChanged||['number','deadline','open','started','official'].some(key=>round[key]!==data.lineupRound[key]))){
          api.invalidateReads?.();void loadTeam({keepView:true});
        }
        return;
      }
      if(data.round){
        if(ui.tab==='oggi'&&ui.home?.round?.state==='in-corso'&&data.round.round.number===ui.home.round.number&&data.matchup){
          if(data.round.round.state!=='in-corso'){api.invalidateReads?.();void load();return;}
          ui.home=withHomeVotes(ui.home,data.matchup);const home=root.querySelector('.fanta-social-home');if(home)patchRegion(home,page());return;
        }
        if(ui.tab!=='giornata'||data.round.round.number!==ui.roundNumber||data.matchup?.id&&data.matchup.id!==ui.matchupId)return;
        ui.round=data.round;
        if(data.matchup){ui.matchup=data.matchup;ui.liveError=null;}
        patchRegion(root.querySelector('.fanta-main'),'<main class="fanta-main">'+page()+'</main>');
        bindLiveStudio();
        if(ui.sheet?.player){
          const sheetRoot=document.getElementById('v2-sheet-root');
          lastSheetHtml=sheet();
          if(sheetRoot&&!sheetRoot.hidden&&lastSheetHtml)patchRegion(sheetRoot,'<div id="v2-sheet-root">'+lastSheetHtml+'</div>');
          else if(!lastSheetHtml)closePlayerSheet();
        }
      }else if(ui.tab==='schedine'&&slipServices?.applyLive){
        slipServices.applyLive(data);
        const context=slipContext();
        slips.tick(context);
        const selector='.fanta-native-slips :is(.ticket-matches,[data-os-content])';
        const track=root.querySelector(selector);
        if(!track)return;
        const template=document.createElement('template');template.innerHTML=page();
        const fresh=template.content.querySelector(selector);
        if(!fresh)return;
        fresh.className=track.className;
        patchRegion(track,fresh.outerHTML);
        slips.bind(root,context,{keepDetail:true});
        bindStyledSelects(root);
      }
    }
  });sportsStream.start();
  let slipOpeningKey=null;
  const homeSubmissionStream=createSportsPush({
    context:()=>!demo&&!destroyed&&!suspended&&!fantaPaused()&&ui.mode==='fanta'&&ui.tab==='oggi'&&ui.home&&league()&&api.auctionSocket!==false
      ?{mode:'fanta-lineup',league:league().id,competition:ui.home.competition?.id}:null,
    apply:({lineupRound:phase})=>{
      if(!phase||!ui.home||ui.tab!=='oggi')return;
      if(changedAvailability(phase)&&ui.studio&&phase.open){
        api.invalidateReads?.();void loadTeam({keepView:true});
      }
      const next=ui.home.nextLineup||(['da-schierare','schierata'].includes(ui.home.round.state)
        ?{round:ui.home.round.number,deadline:ui.home.round.deadline,savedAt:ui.home.lineup?.savedAt}:null);
      if(phase.number===next?.round&&(next.open!==phase.open||next.deadline!==phase.deadline)){
        ui.home={...ui.home,nextLineup:{...next,open:phase.open,deadline:phase.deadline}};
        paintHomeActions();
      }else if(phase.open&&phase.number!==next?.round){
        api.invalidateReads?.();void load();
      }
      const key=[league()?.id,ui.home.competition?.id,phase.number].join(':');
      if(phase.open&&slipOpeningKey!==key&&homeSlip()?.number!==phase.number){
        slipOpeningKey=key;
        void slipServices?.refreshSnapshot?.().then(()=>paintHomeActions()).catch(()=>{});
      }
    }
  });homeSubmissionStream.start();
  function paintHomeActions(){
    const home=root.querySelector('.fanta-social-home');
    if(!destroyed&&!suspended&&ui.tab==='oggi'&&ui.home&&home)patchRegion(home,page());
  }
  function refreshLive(){return Promise.all([sportsStream.wake(),homeSubmissionStream.wake()]);}

  let homeVoteJob=null;
  function hydrateHomeVotes(){
    const home=ui.home,id=league()?.id;if(!home?.match?.live||homeVoteJob||['home','away'].every(k=>Number.isInteger(home.match.live[k]?.withVote)))return;
    homeVoteJob=(async()=>{let matchup=ui.matchup;
      if(!matchup||ui.roundNumber!==home.round.number||![matchup.home?.team?.id,matchup.away?.team?.id].includes(home.me.teamId)){const round=await api.round(id,home.round.number);const pick=round.matchups.find(m=>m.isMine)||round.matchups.find(m=>[m.home?.team?.id,m.away?.team?.id].includes(home.me.teamId));if(!pick)return;matchup=await api.matchup(id,home.round.number,pick.id);}
      if(!destroyed&&ui.home===home&&league()?.id===id){ui.home=withHomeVotes(home,matchup);if(!suspended&&ui.tab==='oggi')render();}
    })().catch(()=>{}).finally(()=>{homeVoteJob=null;});
  }
  async function load() {
    ui.error = null;
    if(bootstrap?.me.access==='pilot'&&!bootstrap.me.pilotTeam){ui.me=bootstrap.me;bootstrap=null;}
    if(bootstrap){const b=bootstrap;bootstrap=null;ui.me=b.me;ui.leagues=b.leagues;ui.teamChoices=b.teamChoices||[];ui.choiceError=b.autoClaimError||null;ui.choiceLeagueId=b.choiceLeagueId||null;ui.leagueId=ui.choiceLeagueId||b.home?.league.id||ui.leagueId;ui.home=b.home;hydrateHomeVotes();ui.round=b.round;ui.roundNumber=b.round?.round.number;ui.matchup=b.matchup;ui.matchupId=b.matchup?.id;ui.side=b.matchup?.away?.team.id===b.home?.me.teamId?'away':'home';ui.lega.data=b.league;ui.squadra.data=b.team;if(b.team)ui.squadra.loadedAt=Date.now();if(b.team)setDraft(draftFrom(b.team.lineup||{formation:b.team.previous?.formation||'4-4-2'},b.team.roster));render();if(ui.choiceLeagueId||!ui.leagues.length||fantaPaused())return;if(ui.tab==='squadra'&&!ui.squadra.data)await loadTeam();if(needsLeagueDetails(ui.tab)&&!ui.lega.data)await loadLega();if(ui.tab==='giornata'&&!ui.round)await loadRound(Number(readAppRoute()?.round)||ui.home?.round.number);return;}
    try {
      if (!ui.me) ui.me = await api.me();
      if(ui.me.access==='pilot'&&!ui.me.pilotTeam){ui.pilot=await api.pilotTeams();render();return;}
      if (!ui.leagues.length) ui.leagues = await api.leagues();
      if(!ui.leagues.length){ui.teamChoices=await api.teamChoices?.()||[];ui.choiceLeagueId=ui.teamChoices[0]?.id||null;render();return;}
      if(fantaPaused()){render();return;}
      const id = league()?.id;
      ui.home = id ? await api.home(id) : null;hydrateHomeVotes();
      if (ui.tab === 'giornata') await loadRound(ui.roundNumber, { keepMatchup: true });
      if (ui.tab === 'squadra') await loadTeam();
      if(needsLeagueDetails(ui.tab))await loadLega();
    } catch (e) {
      ui.error = 'Non riusciamo a leggere i dati del Fanta. Controlla la connessione.';
    }
    render();
  }

  // ----- Lega -----
  let membershipRevision=0,refreshMembershipOnResume=false;
  async function refreshMembership({listChanged=false,currentChanged=false}={}){
    api.invalidateReads?.();
    const id=league()?.id,revision=++membershipRevision;
    if(suspended){ui.lega.data=null;refreshMembershipOnResume=true;return;}
    if(!id||destroyed)return;
    if(ui.choiceLeagueId){
      const next=await api.bootstrap(id).catch(()=>null);
      if(!next||destroyed||suspended||revision!==membershipRevision||ui.choiceLeagueId!==id)return;
      bootstrap=next;await load();return;
    }
    const visible=needsLeagueDetails(ui.tab);
    const data=await Promise.all([currentChanged?api.home(id):null,currentChanged&&visible?api.league(id):null,listChanged?api.leagues():null]).catch(()=>null);
    if(!data||destroyed||suspended||id!==league()?.id||revision!==membershipRevision)return;
    if(data[0]){ui.home=data[0];hydrateHomeVotes();}
    if(currentChanged)ui.lega.data=data[1];
    if(data[2]){
      const wasPaused=fantaPaused();
      ui.leagues=data[2];
      if(!ui.leagues.some(l=>l.id===id)){setMode('bar',{page:'barleague'});return;}
      repaintIdentity();
      if(wasPaused!==fantaPaused()){repaintGameAccess(wasPaused);return;}
    }
    if(!ui.studio&&!ui.sheet&&['oggi','lega','classifica','presidente'].includes(ui.tab)&&!root.querySelector('form:focus-within'))render();
  }
  async function loadLega() {
    ui.lega.data = null; render();
    try { ui.lega.data = await api.league(league()?.id); }
    catch { ui.error = 'Non riusciamo a leggere la lega.'; }
    render();
  }

  async function manageAuction(button,{onlyUnscheduled=false}={}){
    if(configuringAuction||!inPresidentTool('asta'))return;
    configuringAuction=true;
    if(button){button.disabled=true;button.setAttribute('aria-busy','true');}
    const id=league()?.id;
    try{
      const details=await api.league(id);
      if(destroyed||suspended||league()?.id!==id||!inPresidentTool('asta')||!details.isAdmin||details.league.kind==='pilot')return;
      if(onlyUnscheduled&&['running','scheduled'].includes(details.auction.status))return;
      ui.asta.wizard=details.auction.status==='running'?null:auctionWizard(details);
      ui.asta.panel=0;
      openTab('asta',undefined,undefined,true,'asta');
    }catch(error){toast(error.message);}finally{configuringAuction=false;if(button){button.disabled=false;button.removeAttribute('aria-busy');}}
  }
  async function submitAuctionWizard(){
    const w=ui.asta.wizard;if(!w||w.busy)return;
    w.error=null;
    if(w.step===1&&w.timing==='scheduled')w.startsAt=readDateTime(root.querySelector('[data-site-datetime="startsAt"]'));
    if(w.step<3){
      if(w.step===1&&w.timing==='scheduled'&&!(Date.parse(w.startsAt)>Date.now()))w.error='Scegli una data e un orario futuri.';
      else{
        w.step++;ui.asta.keepWizardScroll=false;
        history.pushState({...history.state,qdqAuctionStep:w.step},'',location.href);
      }
      render();return;
    }
    const id=league()?.id,mode=w.type==='lampo'?'live':w.mode;
    const nomination=w.type==='lampo'?'random':w.type==='iniziale'?'personal':w.nomination;
    const config={budget:Number(w.budget),nomination,playerOrder:w.type==='riparazione'?w.playerOrder:'roles',teamOrder:nomination==='personal'&&w.turns==='custom'?w.teamOrder:null};
    const settings={type:w.type,config},computerTeams=mode==='live'?!!w.computerTeams:undefined;
    w.busy=true;render();
    try{
      const a=await (w.timing==='now'?api.auctionStartNow(id,mode,computerTeams,settings):api.auctionSchedule(id,{...settings,mode,computerTeams,startsAt:new Date(w.startsAt).toISOString()}));
      if(destroyed||suspended||league()?.id!==id||ui.asta.wizard!==w)return;
      const steps=history.state?.qdqAuctionStep||1;
      ui.asta.wizard=null;applyAuction(a);render();
      if(steps>1)history.go(1-steps);
      if(a.status==='scheduled')toast('Asta programmata.');
    }catch(error){if(ui.asta.wizard===w){w.error=error.message;w.busy=false;render();}}
  }

  function handleLega(el) {
    const d=el.dataset,l=ui.lega,id=league()?.id;
    if (d.legaSub) {
      if(l.sub===d.legaSub)return true;
      if(d.legaSub==='calendario')resetCalendar();
      writeAppRoute({mode:'fanta',page:ui.tab,section:d.legaSub,league:league()?.id});
      l.sub=d.legaSub;l.auctionError=null;render();return true;
    }
    if (d.legaRound) {
      l.openRound=el.getAttribute('aria-expanded')==='true'?-1:Number(d.legaRound);
      render();return true;
    }
    if (d.legaInvite) {
      const invite=linkedInvite(ui.home?.league,barLeagues)||linkedInvite(l.data?.league,barLeagues);
      if(!invite)return true;

      else navigator.clipboard?.writeText(invite.url).then(() => { l.copied = true; render(); setTimeout(() => { l.copied = false; if (['lega','oggi'].includes(ui.tab)) render(); }, 2000); }).catch(() => {});
      return true;
    }
    return false;
  }

  // Carica una giornata e la sfida scelta (di default quella dell'utente).
  async function loadRound(number, { keepMatchup = false, matchup = null } = {}) {
    const mine = ++request, id = league()?.id;
    const wantedMatchup = matchup || (keepMatchup ? ui.matchupId : null);
    ui.round = null;ui.matchup=null;ui.matchupId=null;ui.liveError=null;ui.liveFlips.clear();render();
    try {
      const roundNumber=number??ui.home?.round.number;
      const snapshot=api.studio?await api.studio(id,roundNumber,wantedMatchup):null;
      const round=snapshot?.round??await api.round(id,roundNumber);
      if (mine !== request) return;
      ui.round = round; ui.roundNumber = round.round.number;
      const selected=round.matchups.find(m=>m.id===wantedMatchup);
      if(matchup&&!selected){ui.liveError='Questa sfida non è disponibile nella giornata.';render();return;}
      const pick=selected||round.matchups.find(m=>m.isMine)||round.matchups[0];
      if(snapshot&&(!pick||snapshot.matchup?.id===pick.id)){
        ui.matchupId=pick?.id||null;
        if(snapshot.matchup)showLiveMatchup(snapshot.matchup,keepMatchup&&!matchup);
        render();return;
      }
      await loadMatchup(pick?.id, mine, keepMatchup && !matchup);
    } catch {
      if (mine === request) { ui.liveError = 'Non riusciamo a leggere la giornata.'; render(); }
    }
  }

  async function loadMatchup(matchupId,mine=++request,keepSide=false,side) {
    ui.matchupId=matchupId;ui.matchup=null;ui.liveError=null;ui.liveFlips.clear();
    if(side)ui.side=side;
    render();
    if (!matchupId) return;
    let matchup;
    try{matchup=await api.matchup(league()?.id,ui.roundNumber,matchupId);}
    catch{if(mine===request){ui.liveError='Non riusciamo a leggere la sfida.';render();}return;}
    if (mine !== request) return;
    showLiveMatchup(matchup,keepSide,side);
    render();
  }

  function showLiveMatchup(matchup,keepSide,side){
    ui.matchup = matchup;if(ui.home?.round.number===ui.roundNumber)ui.home=withHomeVotes(ui.home,matchup);
    const myTeam = ui.home?.me.teamId;
    if (!keepSide&&!side) ui.side = matchup.away.team.id === myTeam ? 'away' : 'home';
  }

  function selectLeague(id){
    resetCalendar();
    api.setCompetition?.(null);writeAppRoute({mode:'fanta',page:'oggi',league:id});ui.leagueId=id;void trades.check();store.set('qdq:fantaLeague',id);
    ui.sheet=null;ui.home=null;ui.round=null;ui.roundNumber=null;ui.squadra.data=null;ui.asta.data=null;ui.asta.players=null;ui.asta.releaseDraft=null;ui.lega.data=null;ui.tab='oggi';ui.adminTool=null;stopAuction();render();void load();
  }

  function setMode(mode,barPage) {
    if (mode === ui.mode) return;
    ui.mode = mode;
    store.set('qdq:mode', mode);
    const target=typeof barPage==='object'?barPage:{page:barPage};
    if(mode==='bar'&&!target.page)target.page='lega';
    onModeChange(mode,{...target,fantaLeague:league()?.id});
    if (mode === 'bar') return;
    render();
    scrollTo(0, 0);
  }

  function openTab(tab, round, matchup,record=true,tool=null) {
    if(tab==='solleciti'&&!isPresident())tab='oggi';
    if(record&&tab==='presidente'&&ownsLinkedBar()&&!tool){setMode('bar','admin');return;}
    const previouslyManaged=ui.adminTool==='asta';
    ui.adminTool=fantaPresidentTool(tab,tool);
    if(previouslyManaged&&ui.adminTool!=='asta')ui.asta.wizard=null;
    if(tab==='io'){tab='impostazioni';ui.presidentGroup='account';}
    if(tab==='schedine')slips.enter();
    if (tab === 'formazione') { tab = 'squadra'; ui.squadra.sub = 'formazione'; }
    if(tab==='giornata'&&round==null&&ui.tab!=='giornata')round=ui.home?.round.number;
    if(tab==='giornata'&&ui.tab!=='giornata')ui.liveFrom={tab:ui.tab,scroll:root.querySelector('.os-track')?.scrollLeft||0};
    if(ui.tab==='giornata'&&tab!=='giornata')request++;
    if(tab==='classifica'){
      if(!['classifica','calendario','schedine'].includes(ui.lega.sub))ui.lega.sub='classifica';
      if(ui.tab!==tab&&!(ui.tab==='giornata'&&!record))resetCalendar();
    }
    if(tab==='lega')ui.lega.sub=null;
    if(record)writeAppRoute({mode:'fanta',page:tab,section:ui.adminTool||(['lega','classifica'].includes(tab)?ui.lega.sub:null),league:league()?.id,round:tab==='schedine'?(round||null):tab==='giornata'?(round||ui.roundNumber||ui.home?.round.number):null});
    if(tab==='asta'&&ui.tab!=='asta')ui.asta.from=ui.tab;
    ui.tab=tab;ui.sheet=null;ui.studio=null;
    if(fantaPaused()){stopAuction();void auctionStream?.check();render();return;}
    if(tab==='asta'){startAuction();render();if(!previouslyManaged&&inPresidentTool('asta'))void manageAuction(null,{onlyUnscheduled:true});}
    else {ui.asta.wizard=null;ui.asta.panel=0;stopAuction();void auctionStream?.check();}
    if (tab === 'giornata' && (round != null || !ui.round || !ui.matchup)) { loadRound(round != null ? Number(round) : null, { matchup }); }
    else if (tab === 'squadra' && (!ui.squadra.data||Date.now()-(ui.squadra.loadedAt||0)>60000)) loadTeam({keepView:!!ui.squadra.data});
    else if (tab==='oggi'&&!ui.home){render();void load();}
    else if (needsLeagueDetails(tab) && !ui.lega.data) loadLega();
    else render();
    if(tab==='scambi')trades.enter();
    if(tab==='solleciti')void refreshLineupReminder(true);
    if(tab==='oggi'){void trades.check();void refreshLineupReminder();}
    scrollTo(0, 0);
  }

  function closeLiveStudio(){
    const {tab='oggi',scroll=0}=ui.liveFrom||{};
    const previous=readAppRoute(globalThis.history?.state?.qdqPreviousRoute||'');
    if(previous?.mode==='fanta'&&previous.league===league()?.id&&previous.page===tab){history.back();return;}
    ui.liveFrom=null;
    writeAppRoute({mode:'fanta',page:tab,section:tab==='squadra'?ui.squadra.sub:['lega','classifica'].includes(tab)?ui.lega.sub:null,league:league()?.id},{replace:true});
    openTab(tab,undefined,undefined,false);
    if(scroll)window.requestAnimationFrame?.(()=>window.requestAnimationFrame(()=>{const track=root.querySelector('.os-track');if(ui.tab===tab&&track)track.scrollLeft=scroll;}));
  }

  // Trascinamento nella formazione: stesse regole del tocco, controllate sulla bozza.
  const dragOptions = {
    signal:lifecycle.signal,
    onStart:()=>{lastStudioTap=null;studioBeforeDrag={...ui.studio};},
    canDrop: (drag, target) => {
      const sq = ui.squadra;
      if(!ui.studio||sq.saving||suspended||!sq.draft||sq.data?.round.locked)return false;
      const player=sq.data.roster.find(p=>p.id===drag.id);
      if(!player)return false;
      const fromField=drag.from.startsWith('slot:');
      if(target==='flip')return true;
      if(target==='bench')return fromField;
      if(fromField&&target.startsWith('bench:')){
        const reserve=sq.draft.bench[Number(target.slice(6))];
        return sq.data.roster.some(p=>p.id===reserve&&p.role===player.role);
      }
      return canDropOn(sq.draft,sq.data.roster,drag,target,sq.data.rules.benchMax);
    },
    onFlip:drag=>{
      const studio=document.querySelector('.fs-flip-stage')?.closest('.fs');
      if(!studio||!ui.studio)return;
      const toBench=drag.from.startsWith('slot:');
      ui.studio.benchOpen=toBench;ui.studio.slot=null;
      if(toBench){
        ui.studio.role=drag.from[5];
        filterStudioBench(studio,ui.studio.role);
        studio.querySelector('.fs-grid').scrollTop=0;
      }
      flipStudio(studio,toBench);lastSheetHtml=null;
    },
    onCancel:({from,flipped,commit})=>{
      if(ui.studio&&flipped){
        if(!commit&&studioBeforeDrag)ui.studio=studioBeforeDrag;
        else if(from.startsWith('slot:'))ui.studio.slot=from.slice(5);
        renderSheet();
      }
      studioBeforeDrag=null;
    },
    onDrop: (drag, target) => {
      studioBeforeDrag=null;
      const sq = ui.squadra;
      if(drag.from==='bench'&&target===`bench:${sq.draft.bench.indexOf(drag.id)}`)return;
      const wasIncomplete=missingOf(sq.draft)>0;
      setDraft(dropOn(sq.draft, drag, target, sq.data.rules.benchMax, sq.data.roster));
      if(ui.studio){
        ui.studio.slot=null;
        if(target.startsWith('slot:')||drag.from.startsWith('slot:')&&target.startsWith('bench:'))ui.studio.benchOpen=false;
        if(wasIncomplete&&!missingOf(sq.draft))ui.studio.role='tutti';
      }
      render();
    },
  };
  const studioRoot=document.getElementById('v2-sheet-root');if(studioRoot)studioDrag=enableDrag(studioRoot,dragOptions);
  on(studioRoot,'keydown',e=>{
    const reserve=e.target.closest('.fs-grid [data-st-player]:not(:disabled)');
    const sq=ui.squadra;
    if(!reserve||!ui.studio?.benchOpen||sq.saving||sq.data?.round.locked||!sq.draft||studioDrag.active())return;
    const arrows=['ArrowUp','ArrowLeft','ArrowDown','ArrowRight'],direction=arrows.indexOf(e.key);
    if(direction<0)return;
    e.preventDefault();
    const id=reserve.dataset.stPlayer,next=benchMove(sq.draft,id,direction<2?-1:1);
    if(next===sq.draft)return;
    setDraft(next);ui.studio.benchFocus=id;render();
    [...studioRoot.querySelectorAll('.fs-grid [data-st-player]')].find(el=>el.dataset.stPlayer===id)?.focus({preventScroll:true});
  });

  const auctionLocked=()=>ui.tab==='asta'&&ui.asta.data?.status==='running'&&!ui.asta.wizard;
  function requestAuctionExit(resume){
    pendingAuctionNavigation=resume;ui.sheet={auctionExit:true};renderSheet();
  }
  on(document,'click',e=>{
    if(!auctionAudioChosen&&e.isTrusted&&e.target.closest('.auction-room,[data-go="asta"],[data-auction-manage]')){
      auctionAudioChosen=true;
      void auctionSound.set(true);
    }
    if(ui.tab!=='asta'||replayingAuctionNavigation)return;
    const selector='[data-auction-exit],[data-tab],[data-go],[data-mode],[data-app-mode],[data-league],[data-bar-page],[data-action="leagues"],a[href]';
    const action=e.target.closest(selector);
    if(!action||action.matches('[data-go="asta"],[data-mode="fanta"],[data-app-mode="fanta"]'))return;
    if(!ui.asta.wizard?.busy&&!auctionLocked())return;
    e.preventDefault();e.stopImmediatePropagation();
    if(ui.asta.wizard?.busy)return;
    const href=action.getAttribute('href'),data=JSON.stringify(action.dataset);
    requestAuctionExit(()=>{(action.isConnected?action:[...document.querySelectorAll(selector)].find(el=>el.getAttribute('href')===href&&JSON.stringify(el.dataset)===data))?.click();});
  },{capture:true});
  on(window,'popstate',e=>{
    const next=readAppRoute();if(replayingAuctionNavigation||!auctionLocked()||next?.mode==='fanta'&&next.page==='asta'&&(!next.league||next.league===league()?.id))return;
    e.stopImmediatePropagation();
    const destination=location.href,state=e.state;
    writeAppRoute({mode:'fanta',page:'asta',league:league()?.id});
    requestAuctionExit(()=>{history.replaceState(state,'',destination);window.dispatchEvent(new PopStateEvent('popstate',{state}));});
  },{capture:true});

  on(document,'click',e=>{const trigger=e.target.closest('[data-fanta-chat]');if(trigger)document.dispatchEvent(new CustomEvent('quasi:open-chat',{detail:{league:league()?.id,trigger}}));});
  on(window,'offline',()=>{if(ui.tab==='schedine')render();});
  on(window,'online',()=>{if(ui.tab==='schedine')render();});
  on(root,'error',e=>{if(e.target.matches?.('img[data-fanta-photo]'))e.target.hidden=true;},{capture:true});
  on(root,'click', handle);
  on(document,'click',e=>{if(e.target.closest('#app-header'))handle(e);});
  on(document.getElementById('v2-sheet-root'),'click', handle);
  on(window,'keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&ui.studio){if(ui.studio.benchOpen)handleSquadra({stBenchPanel:'close'},e);else{closeLineupStudio();renderSheet();}}});
  on(window,'keydown',e=>{if(e.key==='Escape'&&ui.tab==='giornata'&&!ui.sheet){e.preventDefault();closeLiveStudio();}});
  on(window,'keydown', e => { if (e.key === 'Escape' && ui.sheet) { if(ui.sheet.player){e.preventDefault();closePlayerSheet();return;}pendingAuctionNavigation=null;ui.sheet = null; renderSheet(); } });

  async function enterClaimedTeam(data,id){
    bootstrap=data;ui.leagueId=id;ui.tab='oggi';store.set('qdq:fantaLeague',id);
    await load();writeAppRoute({mode:'fanta',page:'oggi',league:id});
    document.dispatchEvent(new window.CustomEvent('quasi:fanta-team-claimed',{detail:{league:id}}));
    toast('La tua squadra ti aspetta!');
  }
  async function chooseTeam(id,team){
    if(ui.claimingTeam)return;ui.claimingTeam=team;ui.choiceError=null;render();
    try{
      await api.claimTeam(id,team);api.invalidateReads?.();const data=await api.bootstrap(id);
      if(!destroyed)await enterClaimedTeam(data,id);
    }catch(err){
      if(destroyed)return;ui.choiceError=err.message;
      // A timeout can arrive after the assignment committed. Re-read ownership
      // before offering another team; never issue a second assignment blindly.
      try{api.invalidateReads?.();const data=await api.bootstrap(id);if(destroyed)return;
        if(data.leagues.some(l=>l.id===id)){ui.choiceError=null;await enterClaimedTeam(data,id);}
        else{ui.teamChoices=data.teamChoices||[];ui.choiceLeagueId=data.choiceLeagueId||ui.teamChoices[0]?.id||null;}
      }catch{/* Keep the picker and its retry control available. */}
    }finally{ui.claimingTeam=null;if(!destroyed)render();}
  }

  function handle(e) {
    if(e.target.closest('.fanta-native-slips'))return;
    const el = e.target.closest('[data-team-claim],[data-demo-scenario],[data-releases-confirm],[data-release-toggle],[data-release-undo],[data-releases-done],[data-pilot-pick],[data-pilot-claim],[data-competition-open],[data-team-roster],[data-mode],[data-tab],[data-go],[data-action],[data-league],[data-round],[data-matchup],[data-side],[data-player],[data-view],'
      + '[data-pick-role],[data-studio],[data-st-bench-panel],[data-st-role],[data-st-slot],[data-st-player],[data-st-clear],[data-sq-sub],[data-sq-calendar-more],[data-sq-calendar-previous],[data-sq-filter],[data-sq-roster-role],[data-sq-roster-sort],.fanta-team-formation [data-pitch-flip],[data-formation],[data-slot],[data-pick],[data-unpick],[data-bench-add],[data-bench-pick],[data-bench-remove],[data-lineup],[data-list-add],'
      + '[data-lega-sub],[data-lega-round],[data-lega-invite],[data-auction-manage],[data-auction-exit],[data-auction-exit-confirm],[data-auction-close-confirm],[data-auction-lobby-start],[data-auction-panel],[data-auction-wizard-back],[data-auction-order],'
      + '[data-asta-mode],[data-asta-cancel],[data-asta-close],[data-asta-draw],[data-m-role],[data-m-table],[data-m-clear],[data-m-team],[data-m-confirm],[data-m-undo],'
      + '[data-bid-step],[data-asta-pass],[data-asta-listone],[data-asta-role],[data-asta-pick],[data-asta-amount],[data-asta-call]');
    if(!el?.dataset.stSlot)lastStudioTap=null;
    if (!el || el.disabled||el.getAttribute('aria-busy')==='true') return;
    const d = el.dataset;
    if(d.auctionExitConfirm&&ui.sheet?.auctionExit){
      const resume=pendingAuctionNavigation;pendingAuctionNavigation=null;ui.sheet=null;renderSheet();
      replayingAuctionNavigation=true;try{resume?.();}finally{replayingAuctionNavigation=false;}
      return;
    }
    if(d.auctionManage){void manageAuction(el);return;}
    if(d.auctionExit){if(inPresidentTool('asta'))goToPresident();else openTab(ui.asta.from||'lega');return;}
    if(d.auctionPanel!==undefined){showAuctionPanel(Number(d.auctionPanel));return;}
    const wizard=ui.asta.wizard;
    if(wizard&&!wizard.busy&&d.auctionWizardBack){
      if(wizard.step===1){
        const previous=readAppRoute(history.state?.qdqPreviousRoute||'');
        const bar=linkedBar(),fromPresident=!previous?.section&&(previous?.mode==='bar'&&previous.page==='admin'&&previous.league===bar?.id||previous?.mode==='fanta'&&previous.page==='presidente'&&previous.league===league()?.id);
        ui.asta.wizard=null;
        if(fromPresident)history.back();
        else goToPresident();
      }else if(history.state?.qdqAuctionStep===wizard.step)history.back();
      else{wizard.step--;wizard.error=null;ui.asta.keepWizardScroll=false;render();}
      return;
    }
    if(wizard&&!wizard.busy&&d.auctionOrder!==undefined){const i=Number(d.auctionOrder),j=i+Number(d.step),ids=wizard.teamOrder;if(j>=0&&j<ids.length){[ids[i],ids[j]]=[ids[j],ids[i]];render();}return;}
    if(d.teamClaim){void chooseTeam(d.choiceLeague,d.teamClaim);return;}
    if(d.action==='refresh-team-choices'){el.disabled=true;api.invalidateReads?.();void api.teamChoices().then(choices=>{ui.teamChoices=choices;if(!choices.some(l=>l.id===ui.choiceLeagueId))ui.choiceLeagueId=choices[0]?.id||null;ui.choiceError=null;}).catch(err=>{ui.choiceError=err.message;}).finally(()=>{if(!destroyed)render();});return;}
    if(kind==='public'&&d.demoScenario&&api.setScenario){el.disabled=true;void api.setScenario(d.demoScenario).then(async()=>{ui.sheet=null;ui.home=null;ui.round=null;ui.matchup=null;ui.squadra.data=null;ui.lega.data=null;ui.roundNumber=null;ui.matchupId=null;ui.home=await api.home(league()?.id);await openTab('oggi');}).catch(e=>toast(e.message));return;}
    if(d.pilotPick){ui.sheet={pilotConfirm:d.pilotPick};renderSheet();return;}
    if(d.pilotClaim){el.disabled=true;el.setAttribute('aria-busy','true');const choice=d.pilotClaim==='random'?{random:true}:{teamId:d.pilotClaim};api.pilotClaim(choice).then(async r=>{ui.sheet=null;ui.pilot=null;ui.me={...ui.me,pilotTeam:r.team.id};ui.leagueId=r.league.id;store.set('qdq:fantaLeague',r.league.id);ui.leagues=[];toast('Benvenuto! La tua panchina ti aspetta.');await load();}).catch(async err=>{ui.sheet=null;toast(err.message);try{ui.pilot=await api.pilotTeams();}catch(e){ui.error=e.message;}render();});return;}
    if(d.teamRoster){void openRoster(d.teamRoster);return;}
    if(d.competitionOpen){void switchCompetition(d.competitionOpen);return;}
    if(d.action==='edit-logo'){void editLogo();return;}
    if(d.inviteLeague){openTab('lega');return;}
    if (handleLega(el)) return;
    if (handleAsta(d)) return;
    if (handleSquadra(d,e)) return;
    if(d.mode==='bar'&&d.barPage==='schedina')return openTab('schedine',d.barRound);
    if (d.mode) return setMode(d.mode,d.barRound?{page:'schedina',sourceScope:'fantacalcio',league:d.barLeague,round:d.barRound,match:d.barMatch}:d.presidentGroup?{page:d.barPage,group:d.presidentGroup}:d.barPage);
    if (d.tab) {if(el.closest('.v2-tabbar')&&el.getAttribute('aria-current')==='page')return;if(d.presidentGroup)ui.presidentGroup=d.presidentGroup;if(d.tab==='schedine'&&ui.tab==='schedine')return;if(d.legaOpen)ui.lega.sub=d.legaOpen;return openTab(d.legaOpen==='classifica'?'classifica':d.tab);}
    if(d.go==='formazione'&&(ui.tab==='oggi'||ui.tab==='solleciti')){void openHomeLineup(Number(d.round)||undefined);return;}
    if(d.presidentGroup)ui.presidentGroup=d.presidentGroup;
    if (d.go) return openTab(d.go,d.round,d.mu,true,d.presidentTool);
    if (d.round) {writeAppRoute({mode:'fanta',page:'giornata',league:league()?.id,round:d.round},{replace:true});loadRound(Number(d.round));return;}
    if(d.matchup){if(d.matchup!==ui.matchupId||ui.liveError)void loadMatchup(d.matchup,undefined,false,d.liveSide);return;}
    if (d.player) {
      const side=el.closest('[data-pitch-team]')?.dataset.pitchTeam==='1'?'away':'home';
      if(findPlayer(ui.matchup,d.player,side)){ui.sheet={player:d.player,side,origin:el};renderSheet();}
      return;
    }
    if(d.league){selectLeague(d.league);return;}
    const action = d.action;
    if(action==='close-live-studio'){closeLiveStudio();return;}
    if (action === 'demo-info') { ui.sheet = 'demo'; renderSheet(); return; }
    if (action === 'demo-ok') { store.set('qdq:fantaDemoSeen', '1'); ui.sheet = null; renderSheet(); return; }
    if(action==='leagues')openLeagueSheet({leagues:barLeagues,fantas:ui.leagues,mode:'fanta',activeId:league()?.id,uid:viewerId,esc,trigger:el,
     onSelect:row=>row.fantaId&&ui.leagues.some(item=>item.id===row.fantaId)?selectLeague(row.fantaId):setMode('bar',{page:'lega',league:row.barId}),
     onEntry:page=>setMode('bar',page),readFanta:async id=>fantaHomeStatus(await api.home(id,{fresh:true}))});
    else if (action === 'close-sheet') { if(ui.sheet?.player){closePlayerSheet();return;}pendingAuctionNavigation=null;ui.sheet = null; renderSheet(); }
    else if (action === 'retry') load();
  }

  // Interruttori delle notifiche (pagina Io): si salvano subito.
  on(root,'change', e => {
    const draft=ui.asta.releaseDraft;
    if(e.target.matches('[data-release-team]')&&draft&&!draft.busy){
      draft.teamId=e.target.value;render();
      root.querySelector('.auction-release-roster [role="combobox"]')?.focus({preventScroll:true});
      return;
    }
    const w=ui.asta.wizard;
    if(w&&e.target.closest('[data-auction-wizard]')){
      const dateField=e.target.closest('[data-site-datetime]');
      if(dateField){w.startsAt=readDateTime(dateField);return;}
      const {name,value,checked}=e.target;
      if(name==='computerTeams')w.computerTeams=checked;
      if(['type','mode','timing','startsAt','budget','nomination','playerOrder','turns'].includes(name))w[name]=value;
      if(['type','mode','timing','nomination','turns'].includes(name))render();
      return;
    }
    const key = e.target.dataset?.notify;
    if (!key || !ui.me) return;
    const previous=ui.me.settings;
    ui.me.settings = { ...previous, notify: { ...previous?.notify, [key]: e.target.checked } };
    api.saveSettings(ui.me.settings).then(() => { ui.io.saved = true; render(); setTimeout(() => { ui.io.saved = false; if (ui.tab === 'io') render(); }, 2000); }).catch(() => {ui.me.settings=previous;render();toast('Preferenza non salvata. Riprova tra poco.');});
  });

  on(window,'popstate',event=>{
    const r=readAppRoute();if(r?.mode!=='fanta')return;
    const wizard=ui.asta.wizard;
    if(wizard&&r.page==='asta'&&r.section==='asta'&&r.league===league()?.id){
      wizard.step=event.state?.qdqAuctionStep||1;wizard.error=null;ui.asta.keepWizardScroll=false;render();return;
    }
    if(ui.tab==='giornata'&&r.page!=='giornata')ui.liveFrom=null;
    const changedLeague=r.league&&r.league!==league()?.id&&ui.leagues.some(l=>l.id===r.league);if(changedLeague){ui.leagueId=r.league;void trades.check();ui.home=null;ui.squadra.data=null;ui.round=null;ui.lega.data=null;ui.asta.data=null;api.setCompetition?.(null);}if(r.section){if(r.page==='squadra')ui.squadra.sub=r.section==='studio'?'formazione':r.section;else ui.lega.sub=r.section;}if(changedLeague){ui.tab=r.page;ui.adminTool=fantaPresidentTool(r.page,r.section);ui.sheet=null;ui.studio=null;ui.asta.wizard=null;stopAuction();void load().then(()=>{if(ui.tab==='asta')startAuction();});return;}openTab(r.page,r.round?Number(r.round):undefined,undefined,false,r.section);});
  if(readAppRoute()?.section){if(readAppRoute().page==='squadra')ui.squadra.sub=readAppRoute().section==='studio'?'formazione':readAppRoute().section;else ui.lega.sub=readAppRoute().section;}
  render();
  const socketContext=()=>({league:league()?.id,inRoom:ui.tab==='asta'&&!ui.asta.wizard,active:!destroyed&&!suspended&&!fantaPaused()&&ui.mode==='fanta'&&!ui.choiceLeagueId&&!document.hidden&&navigator.onLine!==false});
  const discoveredAuction=a=>{
    const old=ui.home?.auction,changed=old&&(old.status!==a.status||old.startsAt!==a.startsAt||old.mode!==a.mode||old.type!==a.type);
    const status={status:a.status,startsAt:a.startsAt,mode:a.mode,type:a.type};
    if(old)Object.assign(old,status,{title:auctionTitles[a.type]||old.title});
    if(ui.lega.data?.auction)Object.assign(ui.lega.data.auction,status);
    if(changed&&ui.tab==='oggi')paintHomeStories();
  };
  if(api.auctionSocket===true&&typeof window.WebSocket==='function')auctionStream=createAuctionSocket({context:socketContext,
    onData:(a,clockOffset)=>{
      ui.asta.lastSync=Date.now();ui.asta.syncError=false;
      observeCompetitionActivation(a);
      if(ui.tab==='asta'){applyAuction(a,{clockOffset});showAuctionConnection();}
    },onStatus:discoveredAuction,onPresence:ids=>{
      if(JSON.stringify(ids)===JSON.stringify(ui.asta.presence))return;
      ui.asta.presence=ids;
      if(ui.tab==='asta'&&!ui.asta.wizard&&ui.asta.data?.status==='running')render();
    },onConnection:()=>{if(ui.tab==='asta')showAuctionConnection();},
  });
  const ready=load().then(async()=>{
    void auctionStream?.check();void trades.check();
    if(destroyed||suspended||fantaPaused())return;
    reminderRead={id:league()?.id,competition:ui.home?.competition?.id,at:Date.now()};
    if(ui.tab==='asta'){startAuction();if(inPresidentTool('asta'))void manageAuction(null,{onlyUnscheduled:true});}
    if(entryRoute?.mode!=='fanta'||entryRoute.league!==league()?.id)return;
    const round=Number(entryRoute.round)||null;
    if(ui.tab==='squadra'&&entryRoute.section==='studio')await openHomeLineup(round);
    if(ui.tab==='giornata'&&round&&ui.roundNumber!==round)await loadRound(round);
  });
  const auctionWatch=!auctionStream&&api.auctionStatus?watchAuction({
    read:id=>api.auctionStatus(id),
    context:()=>({league:league()?.id,active:!destroyed&&!suspended&&!fantaPaused()&&ui.mode==='fanta'&&ui.tab!=='asta'&&!ui.choiceLeagueId&&!document.hidden&&navigator.onLine!==false}),
    onStatus:discoveredAuction,
  }):null;
  on(document,'visibilitychange',()=>{void auctionStream?.check();if(!document.hidden&&!fantaPaused()){if(ui.tab==='asta')void pollAuction();else void auctionWatch?.check();}});
  void ready.then(()=>auctionWatch?.check());
  // In demo la spiegazione si apre da sola la prima volta.
  if (kind==='public' && store.get('qdq:fantaDemoSeen') !== '1' && ui.mode === 'fanta') { ui.sheet = 'demo'; renderSheet(); }
  const tradeTimer=api.tradeStatus?setInterval(()=>void trades.check(),20000):null;
  on(document,'quasi:league-update',e=>{
    const {change,league:id}=e.detail||{};
    if(change==='game-access'){applyGameAccess(e.detail,e.detail.fantaLeague||id);return;}
    if(id===league()?.id&&change?.startsWith('trade-'))void trades.check({force:true});
    if(change==='members'&&(id===linkedBar()?.id||e.detail.fantaLeague===league()?.id))void leagueWorkspaceView?.refresh();
    if(change==='fanta-members'&&id===league()?.id){void leagueWorkspaceView?.refresh();void refreshMembership({listChanged:true});}
    const standaloneChanged=change==='fanta-identity'&&ui.leagues.some(l=>l.id===id);
    const nativeLinkChanged=change==='identity'&&e.detail?.fantaLeague===league()?.id&&!!league()&&!linkedBar();
    if(standaloneChanged||nativeLinkChanged)void refreshMembership({listChanged:true});
  });
  on(window,'online',()=>void trades.check());
  on(document,'quasi:chat-reconnect',()=>{if(fantaPaused()&&!linkedBar())void refreshMembership({listChanged:true});});
  on(document,'visibilitychange',()=>{if(!document.hidden&&!fantaPaused()){void trades.check();void refreshLineupReminder();}});
  let expiredHome=null;
  timer=setInterval(()=>{if(suspended||fantaPaused())return;tickCountdowns(root);if(ui.tab==='schedine')slips.tick(slipContext());
   if(ui.tab==='oggi'||ui.tab==='solleciti')void refreshLineupReminder();
   if(ui.tab==='oggi'&&tickHomeCountdowns(root)&&expiredHome!==ui.home){expiredHome=ui.home;api.invalidateReads?.();void load();}
  },1000);


  function repaintGameAccess(wasPaused){
    if(destroyed||suspended)return;
    if(wasPaused!==fantaPaused()){
      request++;ui.sheet=null;ui.studio=null;ui.home=null;ui.round=null;ui.matchup=null;ui.squadra.data=null;ui.lega.data=null;ui.asta.data=null;
      api.invalidateReads?.();stopAuction();void auctionStream?.check();void refreshLive();
      render();if(!fantaPaused())void load();
      return;
    }
    if(fantaPaused())return;
    if(ui.tab==='schedine')slips.tick(slipContext());
    else paintHomeActions();
  }
  function applyGameAccess({key,enabled},id){
    const entry=ui.leagues.find(item=>item.id===id);
    const field=key==='fantaEnabled'?'accessEnabled':key==='fantaSlipsEnabled'?'slipsEnabled':null;
    if(!entry||!field||typeof enabled!=='boolean')return;
    const wasPaused=fantaPaused();entry[field]=enabled;
    if(id!==league()?.id)return;
    if(ui.lega.data?.league)ui.lega.data.league[field]=enabled;
    const input=root.querySelector(`[data-league-game-access] input[name="${key}"]`);
    if(input)input.checked=enabled;
    repaintGameAccess(wasPaused);
  }
  return {
    ready,
    get leagueId(){return league()?.id;},
    get hasTeam(){return ui.leagues.some(l=>l.id===ui.leagueId);},
    setBarLeagues:(next)=>{
      const previous=leagueIdentityKey(currentIdentity());
      const wasPaused=fantaPaused();
      barLeagues=next;
      if(previous!==leagueIdentityKey(currentIdentity()))repaintIdentity();
      for(const entry of ui.leagues){
        const settings=barLeagues.find(l=>l.nativeFantaLink?.leagueId===entry.id);
        if(typeof settings?.fantaEnabled==='boolean')entry.accessEnabled=settings.fantaEnabled;
        if(typeof settings?.fantaSlipsEnabled==='boolean')entry.slipsEnabled=settings.fantaSlipsEnabled;
      }
      const bar=linkedBar();
      for(const input of root.querySelectorAll('[data-league-game-access] input'))if(typeof bar?.[input.name]==='boolean')input.checked=bar[input.name];
      repaintGameAccess(wasPaused);
    },
    refreshMembership,
    suspend:()=>{suspended=true;rosterEditor.close();stopAuction();void auctionStream?.check();ui.sheet=null;ui.studio=null;ui.asta.wizard=null;root.querySelector('.fanta-live-studio')?._pitchCleanup?.();renderSheet();document.body.classList.remove('fanta-sheet-open','fs-open','fanta-auction-page');const sheet=document.getElementById('v2-sheet-root');if(sheet){sheet.hidden=true;sheet.innerHTML='';}},
    resume:(tab,{route}={})=>{suspended=false;ui.mode='fanta';if(refreshMembershipOnResume){refreshMembershipOnResume=false;void refreshMembership({listChanged:true,currentChanged:true});}void trades.check();if(route?.section){if(route.page==='squadra')ui.squadra.sub=route.section;else ui.lega.sub=route.section;}openTab(tab||ui.tab,route?.round?Number(route.round):undefined,undefined,!route,route?.section);},
    reload: () => { api.invalidateReads?.();ui.home = null; ui.sheet = null; ui.squadra.data = null; render(); return load(); },
    refreshLive,
    destroy: () => { destroyed=true;rosterEditor.close();request++;lifecycle.abort();clearInterval(timer);clearInterval(tradeTimer);sportsStream.stop();homeSubmissionStream.stop();stopAuction();auctionSound.close();auctionWatch?.stop();void auctionStream?.stop();root.querySelector('.fanta-live-studio')?._pitchCleanup?.();document.body.classList.remove('fanta-auction-page','fs-open');root.innerHTML='';const sheet=document.getElementById('v2-sheet-root');if(sheet){sheet.hidden=true;sheet.classList.remove('auction-overlay');sheet.innerHTML='';} },
  };
}
