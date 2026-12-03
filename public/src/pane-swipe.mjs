const scrollTracks='.ticket-matches,.bar-ticket-reference,.bar-seriea-calendar,.fanta-roster-scroll,.pitch-slides';

export function animatePaneChange(outgoing,direction,change){
  const doc=outgoing?.ownerDocument;
  if(!outgoing?.animate||!direction||doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return change();

  const {left,top,width,height}=outgoing.getBoundingClientRect();
  const positions=[outgoing,...outgoing.querySelectorAll(scrollTracks)].map(track=>[track.scrollLeft,track.scrollTop]);
  const incoming=change();
  if(!incoming||incoming===outgoing||!width||!height)return incoming;

  // Match details keep all panes mounted so live updates can patch inactive tabs.
  // Move a detached pane, or copy a mounted one to leave its bindings intact.
  const visual=outgoing.isConnected?outgoing.cloneNode(true):outgoing;
  if(visual!==outgoing){
    visual.hidden=false;
    visual.removeAttribute('id');
    visual.querySelectorAll('[id]').forEach(node=>{if(!node.closest('svg'))node.removeAttribute('id');});
  }
  const frame=doc.createElement('div');
  frame.className='pane-swipe-outgoing';
  frame.inert=true;
  frame.setAttribute('aria-hidden','true');
  Object.assign(frame.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
  incoming.parentElement.append(frame);
  frame.append(visual);
  [visual,...visual.querySelectorAll(scrollTracks)].forEach((track,index)=>{
    const [x,y]=positions[index];
    track.scrollLeft=x;track.scrollTop=y;
  });
  const timing={duration:190,easing:'ease-out'};
  const translate=amount=>'translateX('+amount+'%)';
  incoming.animate([{transform:translate(direction*100)},{transform:translate(0)}],timing);
  visual.animate([{transform:translate(0)},{transform:translate(-direction*100)}],timing)
    .finished.then(()=>frame.remove(),()=>frame.remove());
  return incoming;
}
