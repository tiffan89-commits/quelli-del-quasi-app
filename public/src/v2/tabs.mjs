// Navigazione v2: 5 tab al posto delle 10 sezioni.
// Le pagine esistenti di app.mjs restano: qui le raggruppiamo.
export const TABS=[{id:'verdetto',label:'Verdetto',icon:'<path d="M8 21h8m-4-5v5M7 4h10v7a5 5 0 0 1-10 0Zm0 2H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4"/>'},{id:'classifica',label:'Classifica',icon:'<path d="M4 21V10h5v11M10 21V4h5v17M16 21v-6h5v6"/>'},{id:'oggi',label:'Oggi',icon:'<path d="M3 10.5 12 3l9 7.5M5 9v12h5v-7h4v7h5V9"/>'},{id:'quasi',label:'Quasi',icon:'<circle cx="12" cy="7" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'},{id:'legainfo',label:'Lega',icon:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m2-16a3 3 0 0 1 0 6m2 10v-3a6 6 0 0 0-2-4"/>'}];

// page (variabile di app.mjs) -> tab attiva
// "Oggi" è la home storica (pagina 'lega' di app.mjs): dashboard della lega con il tuo Quasi.
export const PAGE_TO_TAB = {
  lega: 'oggi',
  verdetto: 'verdetto',
  altri: 'fanta',
  classifiche: 'lega', quasi: 'lega', chat: 'lega', regolamento: 'lega', admin: 'lega',
  fantaquasi: 'fanta',
  profilo: 'io',
};

export function tabForPage(page){if(page==='impostazioni')return 'legainfo';if(page==='admin')return 'legainfo';return ({lega:'oggi',verdetto:'verdetto',altri:'verdetto',classifiche:'classifica',quasi:'quasi',barleague:'legainfo',partecipanti:'legainfo',regolamento:'legainfo',profilo:'profilo'})[page]||'oggi';}
export function defaultSource(){return 'seriea';}
export function routeForTab(tab){return {page:({oggi:'lega',verdetto:'verdetto',classifica:'classifiche',quasi:'quasi',legainfo:'barleague',profilo:'profilo'})[tab]||'lega',sourceScope:'seriea'};}
export function renderTabBar(active, { hasFanta = true, verdictLabel = 'Verdetto' } = {}) {
  return '<nav class="v2-tabbar" aria-label="Navigazione principale">' +
    TABS.filter(t => t.id!=='profilo'&&(hasFanta || t.id !== 'fanta')).map(t =>
      '<button type="button" class="v2-tab' + (t.id === 'oggi' ? ' v2-home-tab' : '') + (t.id === active ? ' is-active' : '') + '" data-v2-tab="' + t.id + '"' +
      (t.id === active ? ' aria-current="page"' : '') + (t.id==='oggi'?' aria-label="Oggi"':'') + '>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true">' + t.icon + '</svg>' +
      (t.id==='oggi'?'':'<span>'+(t.id==='verdetto'?verdictLabel:t.label)+'</span>')+(t.id==='legainfo'?'<b class="league-unread" data-chat-badge hidden></b>':'')+'</button>'
    ).join('') + '</nav>';
}

export function bindTabBar(onTab) {
  document.querySelectorAll('[data-v2-tab]').forEach(b => { b.onclick = () => onTab(b.dataset.v2Tab); });
}
