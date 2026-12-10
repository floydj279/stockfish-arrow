import {Chess} from '../vendor/chess.mjs';
import {readBoard, squareCenter} from './board-reader.js';
import {PositionTracker} from './position-tracker.js';
import {OPENING_LIST, BOOK_DATA} from './book-data.js';
import {bookMove} from './book.js';
import {materialOffers, sacrificeCandidates, pickSacrifice, describeSacrifice, pickHumanMove, glanceFrom, GLANCE_DEPTH} from './move-style.js';

// Arrow and label colour for each kind of suggestion.
const STYLE = {best: '#b4ef63', human: '#b4ef63', book: '#7cc4ff', sacrifice: '#ffb057'};
// How many candidate moves the engine compares in each mode.
const HUMAN_LINES = 5, SACRIFICE_LINES = 3;
// Why the engine's first choice was passed over, in plain words.
const SKIP_REASON = {
  'gives up material': 'gives up material for compensation only an engine can count on',
  'only works deep in the calculation': 'only works because of something deep in the calculation',
  'retreats home': 'is an odd-looking retreat',
  'king walk': 'is an odd-looking king move',
  'flank pawn lunge': 'is an odd-looking pawn lunge',
  'loose pawn': 'leaves a pawn hanging',
};

if (!document.getElementById('stockfish-arrow-root')) start();
function start() {
  const tracker = new PositionTracker();
  let enabled = false, board = null, currentFen = null, lastKey = '', pending = 0;
  let stablePlacement = '', stableSince = 0, lastUrl = location.href, lastElement = null, lastMove = null;
  let movetime = 1500, dead = false, collapsed = false;
  let human = false, sacrifice = false, openings = [], lastKind = 'best';
  const host = document.createElement('div');
  host.id = 'stockfish-arrow-root';
  host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483646;';
  const shadow = host.attachShadow({mode:'open'});
  shadow.innerHTML = `
    <style>
      :host{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#f3f5ee;font-size:13px}
      *{box-sizing:border-box}button,select,input,textarea{font:inherit}
      #panel{font:13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:#f3f5ee;position:fixed;right:20px;bottom:20px;width:292px;background:#1b211e;border:1px solid #3a463d;border-radius:17px;box-shadow:0 12px 45px #0005;pointer-events:auto;overflow:hidden;max-height:calc(100vh - 24px);overflow-y:auto}
      header{display:flex;align-items:center;gap:9px;padding:14px 16px;background:#232c26;cursor:move;touch-action:none}
      .mark{font-size:25px;color:#b1ef76}h1{font-size:15px;margin:0;letter-spacing:-.3px}small{display:block;font-size:10px;color:#a6b3aa;margin-top:2px;letter-spacing:.6px;text-transform:uppercase}
      #min{margin-left:auto;border:0;background:none;color:#becac0;font-size:20px;cursor:pointer;padding:0 5px}
      #body{padding:15px}#status{line-height:1.5;color:#bdc9c0;min-height:40px;margin:0 0 12px}
      #tag{font-size:10px;font-weight:700;letter-spacing:.7px;text-transform:uppercase;color:#b1ef76;min-height:15px}
      #move{font-size:24px;letter-spacing:-.6px;font-weight:700;color:#b1ef76;margin:0 0 4px;min-height:29px}
      .mode{display:flex;gap:8px;align-items:flex-start;margin:10px 0;cursor:pointer}.mode input{margin:3px 0 0;flex:none}.mode b{display:block;font-weight:600}.mode i{display:block;font-style:normal;font-size:10px;color:#95a297;line-height:1.4}
      .book{display:grid;grid-template-columns:1fr 1fr;gap:5px 10px;margin:6px 0 2px}.book label{display:flex;gap:5px;align-items:flex-start;font-size:11px;line-height:1.3;cursor:pointer}.book input{margin:1px 0 0;flex:none}
      #opening-count{color:#7cc4ff}
      #detail{color:#a4b2a8;font-size:11px;line-height:1.5;margin-bottom:12px}
      button{cursor:pointer;border-radius:9px;border:1px solid #506051;padding:8px 10px;background:#2b372d;color:#e6eee6}button:hover{filter:brightness(1.12)}
      #toggle{background:#ade679;color:#18200f;border:0;font-weight:700;width:100%;padding:10px}#toggle.on{background:#303d33;color:#e5ede6}
      .row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0}select,input,textarea{background:#111713;color:#eff5ed;border:1px solid #455348;border-radius:6px;padding:6px;min-width:0}select{max-width:160px}textarea{width:100%;min-height:67px;resize:vertical;font-size:11px;line-height:1.4}
      details{border-top:1px solid #354138;padding-top:11px;margin-top:12px}summary{cursor:pointer;color:#aabbac;font-size:11px}.note{font-size:10px;color:#95a297;line-height:1.5;margin:9px 0 0}
      .rights{display:flex;gap:10px;flex-wrap:wrap;margin:9px 0}.rights label{display:flex;gap:3px;align-items:center;font-size:11px}.rights input{margin:0}
      #arrow{position:fixed;overflow:visible;pointer-events:none;display:none}#panel.collapsed #body{display:none}#panel.collapsed{width:238px}
      @media(max-width:600px){#panel{right:8px;bottom:8px;width:260px}}
    </style>
    <svg id="arrow" viewBox="0 0 800 800" aria-label="Stockfish suggested move"><defs><marker id="head" markerWidth="5" markerHeight="5" refX="3.4" refY="2.5" orient="auto"><path d="M0 0 L4 2.5 L0 5 Z" fill="#b4ef63"/></marker></defs><circle id="origin" r="15" fill="#b4ef63" opacity=".85"/><line id="line" stroke="#b4ef63" stroke-width="15" stroke-linecap="round" opacity=".88" marker-end="url(#head)"/></svg>
    <section id="panel" aria-label="Stockfish Arrow controls">
      <header><span class="mark">♞</span><div><h1>Stockfish Arrow</h1><small>17.1 Lite · local engine</small></div><button id="min" title="Collapse controls" aria-label="Collapse controls">−</button></header>
      <div id="body"><div id="tag"></div><div id="move">Ready when you are</div><div id="detail">Best move at the selected search time.</div><p id="status" role="status">Open a Chess.com board, then enable the arrow.</p>
        <button id="toggle">Enable arrow</button>
        <div class="row"><label for="time">Think time</label><select id="time"><option value="500">Fast · 0.5 second</option><option value="1500" selected>Balanced · 1.5 seconds</option><option value="4000">Deep · 4 seconds</option><option value="10000">Maximum · 10 seconds</option></select></div>
        <label class="mode"><input type="checkbox" id="human"><span><b>Human moves</b><i>Natural moves only. Skips ideas that only an engine would find.</i></span></label>
        <label class="mode"><input type="checkbox" id="sacrifice"><span><b>Sacrifice finder</b><i>Checks for sacrifices that win the game or material.</i></span></label>
        <details id="openings"><summary>Openings <span id="opening-count"></span></summary>
          <p class="note">Checked openings are played from the book for as long as the game follows them. After that the engine takes over.</p>
          <div class="note">When you are White</div><div class="book" id="book-w"></div>
          <div class="note">When you are Black</div><div class="book" id="book-b"></div>
          <p class="note">If two checked openings fit the same position, the one higher in the list is used.</p>
        </details>
        <details id="position"><summary>Position setup / joining midgame</summary>
          <p class="note">Start before the first move for automatic tracking, or paste the current FEN. If using board settings, confirm whose turn it is and the remaining rights.</p>
          <label class="note" for="fen">Full FEN</label><textarea id="fen" placeholder="Paste the current board's FEN"></textarea><button id="apply">Use FEN</button>
          <div class="row"><label for="turn">To move</label><select id="turn"><option value="w">White</option><option value="b">Black</option></select></div>
          <div class="note">Castling still allowed</div><div class="rights"><label><input type="checkbox" value="K">White O-O</label><label><input type="checkbox" value="Q">White O-O-O</label><label><input type="checkbox" value="k">Black O-O</label><label><input type="checkbox" value="q">Black O-O-O</label></div>
          <div class="row"><label for="ep">En passant square</label><input id="ep" maxlength="2" value="-" style="width:52px" aria-label="En passant target square"></div>
          <button id="settings">Use board + these settings</button><p class="note">Unchecked castling and “−” en passant mean unavailable. These settings matter. Full FEN also preserves the move counters.</p>
        </details><p class="note">For analysis and bot practice. Chess.com prohibits engine help against other players. Alt+Shift+S toggles the arrow.</p>
      </div>
    </section>`;
  document.documentElement.append(host);
  const $ = id => shadow.getElementById(id);
  const status = text => {$('status').textContent = text;};
  function cancel() {
    pending++; lastKey = ''; lastMove = null; $('arrow').style.display = 'none'; $('tag').textContent = '';
    if (!dead) chrome.runtime.sendMessage({type:'CANCEL'}).catch(() => {});
  }
  function setEnabled(value) {
    enabled = value; cancel();
    $('toggle').textContent = value ? 'Pause arrow' : 'Enable arrow'; $('toggle').classList.toggle('on', value);
    $('move').style.color = '';
    if (!value) { $('move').textContent = 'Paused'; $('detail').textContent = 'Click Enable arrow to continue.'; status('The engine is paused.'); }
    else { status('Reading the board…'); tick(); }
  }
  $('toggle').addEventListener('click', () => setEnabled(!enabled));
  $('min').addEventListener('click', () => {collapsed = !collapsed; $('panel').classList.toggle('collapsed',collapsed);$('min').textContent=collapsed?'+':'−';$('min').setAttribute('aria-label',collapsed?'Expand controls':'Collapse controls');});
  $('time').addEventListener('change', () => {movetime=Number($('time').value);chrome.storage.local.set({movetime});cancel();tick();});
  // Style and opening toggles. Any change re-analyses the current position.
  for (const opening of OPENING_LIST) {
    const label = document.createElement('label'), box = document.createElement('input');
    box.type = 'checkbox'; box.value = opening.id;
    label.append(box, opening.name);
    $(opening.side === 'w' ? 'book-w' : 'book-b').append(label);
  }
  const openingBoxes = () => [...shadow.querySelectorAll('.book input')];
  function showToggles() {
    $('human').checked = human; $('sacrifice').checked = sacrifice;
    for (const box of openingBoxes()) box.checked = openings.includes(box.value);
    $('opening-count').textContent = openings.length ? `· ${openings.length} on` : '';
  }
  function togglesChanged() {
    human = $('human').checked; sacrifice = $('sacrifice').checked;
    openings = openingBoxes().filter(box => box.checked).map(box => box.value);   // list order = priority
    chrome.storage.local.set({human, sacrifice, openings});
    showToggles(); cancel(); tick();
  }
  for (const box of [$('human'), $('sacrifice'), ...openingBoxes()]) box.addEventListener('change', togglesChanged);
  chrome.storage.local.get(['movetime', 'human', 'sacrifice', 'openings']).then(data => {
    if ([500,1500,4000,10000].includes(data.movetime)){movetime=data.movetime;$('time').value=String(movetime);}
    human = data.human === true; sacrifice = data.sacrifice === true;
    const known = OPENING_LIST.map(opening => opening.id);
    openings = Array.isArray(data.openings) ? known.filter(id => data.openings.includes(id)) : [];
    showToggles(); if (enabled) { cancel(); tick(); }
  }).catch(()=>{});
  chrome.runtime.onMessage.addListener((message,_sender,reply) => {if(message?.type==='TOGGLE'){setEnabled(!enabled);reply({enabled});}});
  function applyFen(fen) {
    const snap = readBoard(document);
    try {
      const chess = new Chess(fen.trim());
      if (!snap?.placement || chess.fen().split(' ')[0] !== snap.placement) throw new Error('The FEN must match the board currently on screen.');
      const result = tracker.seed(chess.fen());
      if (!result.fen) throw new Error(result.error || 'Invalid position.');
      stablePlacement=snap.placement;stableSince=0;lastElement=snap.boardElement;lastUrl=location.href;
      $('position').open=false;cancel();setEnabled(true);
    } catch(error) {status(error.message);}
  }
  $('apply').addEventListener('click', () => applyFen($('fen').value));
  $('settings').addEventListener('click', () => {
    const snap=readBoard(document);if(!snap?.placement){status('Wait until a complete board is visible.');return;}
    const rights=[...shadow.querySelectorAll('.rights input:checked')].map(e=>e.value).join('')||'-';
    applyFen(`${snap.placement} ${$('turn').value} ${rights} ${$('ep').value.trim()||'-'} 0 1`);
  });
  function draw() {
    if (!enabled || !lastMove || !board?.boardElement.isConnected) {$('arrow').style.display='none';return;}
    const rect=board.boardElement.getBoundingClientRect();
    if(rect.width<40||rect.height<40){$('arrow').style.display='none';return;}
    const a=squareCenter(lastMove.slice(0,2),board.flipped),b=squareCenter(lastMove.slice(2,4),board.flipped);
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),back=.022;
    for(const [name,val] of Object.entries({x1:a.x*800,y1:a.y*800,x2:(b.x-dx/len*back)*800,y2:(b.y-dy/len*back)*800})) $('line').setAttribute(name,val);
    $('origin').setAttribute('cx',a.x*800);$('origin').setAttribute('cy',a.y*800);
    const colour=STYLE[lastKind]||STYLE.best;
    $('line').setAttribute('stroke',colour);$('origin').setAttribute('fill',colour);shadow.querySelector('#head path').setAttribute('fill',colour);
    Object.assign($('arrow').style,{display:'block',left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`});
  }
  function scoreText(score,fen) {
    if(!score)return '';const value=score.value*(fen.split(' ')[1]==='w'?1:-1);
    return score.type==='mate'?`Mate ${Math.abs(value)} · ${value>=0?'White':'Black'}`:`${value>=0?'+':''}${(value/100).toFixed(2)} · White's perspective`;
  }
  function shortScore(score,fen) {
    if(!score)return '?';const value=score.value*(fen.split(' ')[1]==='w'?1:-1);
    return score.type==='mate'?`mate in ${Math.abs(score.value)}`:`${value>=0?'+':''}${(value/100).toFixed(2)}`;
  }
  function legal(fen,uci) {
    try {return Boolean(new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]}));} catch {return false;}
  }
  function sanOf(fen,uci) {
    try {return new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]}).san;} catch {return uci;}
  }
  // Where the opponent's last move landed, so a recapture can be recognised.
  function lastDestination(previousFen,fen) {
    if(!previousFen)return null;
    try {
      const same=text=>text.split(' ').slice(0,4).join(' ');
      return new Chess(previousFen).moves({verbose:true}).find(move=>same(move.after)===same(fen))?.to||null;
    } catch {return null;}
  }
  async function tick() {
    if(dead || document.hidden)return;
    const snap=readBoard(document);
    if(location.href!==lastUrl|| (snap && lastElement && snap.boardElement!==lastElement)) {tracker.reset();cancel();stablePlacement='';lastUrl=location.href;}
    board=snap;
    if(!snap?.placement) {if(lastMove||lastKey)cancel();if(enabled)status(snap?.error||'Waiting for a visible standard Chess.com board.');return;}
    lastElement=snap.boardElement;
    if(snap.placement!==stablePlacement) {stablePlacement=snap.placement;stableSince=Date.now();cancel();return;}
    if(Date.now()-stableSince<180)return;
    const position=tracker.update(snap);currentFen=position.fen;
    draw();
    if(!enabled)return;
    if(!currentFen) {$('move').textContent='Position setup needed';$('detail').textContent='Pieces found · move history unavailable';status('Open Position setup to paste FEN or confirm the board settings.');return;}
    const key=[currentFen,movetime,human,sacrifice,openings.join(',')].join('|');
    if(key===lastKey)return;
    lastKey=key;lastMove=null;$('arrow').style.display='none';$('tag').textContent='';
    const requestId=++pending,fen=currentFen,side=fen.split(' ')[1]==='w'?'White':'Black';
    const fresh=()=>requestId===pending&&enabled;
    // Show a chosen move: arrow, coloured label, and the text lines of the panel.
    const show=(uci,kind,tag,detail,note)=>{
      const now=readBoard(document);
      if(!now||now.placement!==fen.split(' ')[0]) {cancel();return;}
      const move=new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
      lastMove=uci;lastKind=kind;board=now;draw();
      $('tag').textContent=tag;$('tag').style.color=$('move').style.color=STYLE[kind];
      $('move').textContent=`${move.san} · ${move.from} → ${move.to}`;$('detail').textContent=detail;
      status(`${note}${uci[4]?' Promote to '+({q:'queen',r:'rook',b:'bishop',n:'knight'}[uci[4]])+'.':''}`);
    };
    try {
      // 1. Opening book: instant, no engine search.
      const book=bookMove(BOOK_DATA,fen,openings);
      if(book&&legal(fen,book.uci)) {
        const name=OPENING_LIST.find(opening=>opening.id===book.openingId).name;
        show(book.uci,'book',`Book · ${name}`,'Opening book move · no engine search',`${side} to move. Following your ${name} repertoire.`);
        return;
      }
      // 2. Engine search. The style modes compare several candidate moves.
      const multipv=human?HUMAN_LINES:sacrifice?SACRIFICE_LINES:1;
      $('move').style.color='';$('move').textContent='Thinking…';$('detail').textContent=`${side} to move · ${movetime/1000}s search`;status('Stockfish is analyzing this position locally.');
      // Human moves first takes a quick shallow look at every move: a move that
      // looks bad at a glance but good after a deep search is a "computer move".
      let glance=null;
      if(human) {
        const quick=await chrome.runtime.sendMessage({type:'ANALYZE',fen,requestId:`${requestId}g`,movetime:400,depth:GLANCE_DEPTH,multipv:64});
        if(!fresh())return;
        if(quick?.ok) glance=glanceFrom(quick.lines);
      }
      const result=await chrome.runtime.sendMessage({type:'ANALYZE',fen,requestId,movetime,depth:40,multipv,keepHash:human});
      if(!fresh())return;
      const now=readBoard(document);
      if(!now||now.placement!==fen.split(' ')[0]) {cancel();return;}
      if(!result?.ok)throw new Error(result?.error||'The engine did not return a result.');
      const chess=new Chess(fen);
      if(!result.bestmove) {$('move').textContent=chess.isCheckmate()?'Checkmate':chess.isStalemate()?'Stalemate':'No legal move';$('detail').textContent='';status('There is no move to draw in this position.');return;}
      if(!legal(fen,result.bestmove))throw new Error('The engine result does not match the current board.');
      const single={move:result.bestmove,score:result.score,depth:result.depth,pv:result.pv};
      const lines=(result.lines||[]).filter(line=>legal(fen,line.move));
      if(!lines.length)lines.push(single);
      const best=lines[0];
      const info=line=>[scoreText(line.score,fen),`Depth ${line.depth||'—'}`].filter(Boolean).join(' · ');
      const named=line=>`${sanOf(fen,line.move)} (${shortScore(line.score,fen)})`;
      const offers=human||sacrifice?materialOffers(fen):null;
      // 3. Sacrifice finder: have the engine judge every sacrifice in the position.
      if(sacrifice) {
        const candidates=sacrificeCandidates(fen,offers);
        let judged=lines.filter(line=>candidates.some(candidate=>candidate.uci===line.move));
        const unseen=candidates.map(candidate=>candidate.uci).filter(uci=>!lines.some(line=>line.move===uci));
        if(unseen.length&&!candidates.some(candidate=>candidate.uci===best.move)) {
          status(`Checking ${unseen.length} possible sacrifice${unseen.length>1?'s':''}…`);
          const extra=await chrome.runtime.sendMessage({type:'ANALYZE',fen,requestId:`${requestId}s`,movetime,depth:40,multipv:Math.min(SACRIFICE_LINES,unseen.length),searchmoves:unseen,keepHash:true});
          if(!fresh())return;
          if(extra?.ok&&extra.bestmove) judged=judged.concat(extra.lines?.length?extra.lines:[{move:extra.bestmove,score:extra.score,depth:extra.depth,pv:extra.pv}]);
        }
        const pick=pickSacrifice({fen,best,lines:judged.filter(line=>legal(fen,line.move)),candidates});
        if(pick) {
          const label={mate:'forced mate',winning:'winning',material:'wins material',sound:'sound',speculative:'speculative'}[pick.verdict];
          show(pick.move,'sacrifice',`Sacrifice · ${label}`,info(pick),`${describeSacrifice(pick)} ${pick.isBest?'It is also the engine\'s top choice.':`Engine\'s safest move: ${named(best)}.`}`);
          return;
        }
      }
      // 4. Human moves: the most natural move that is nearly as good as the best one.
      if(human) {
        const pick=pickHumanMove({fen,lines,glance,lastTo:lastDestination(tracker.previousFen,fen),offers});
        if(pick?.changed) {
          const why=pick.skipped.map(tag=>SKIP_REASON[tag]).find(Boolean)||'is less natural for almost the same result';
          show(pick.move,'human','Human move',info(pick),`${side} to move. The engine's first choice ${named(best)} ${why}.`);
          return;
        }
        const odd=(pick?.unusual||[]).map(tag=>SKIP_REASON[tag]).find(Boolean);
        show(best.move,'human','Human move',info(best),odd?`${side} to move. This move ${odd}, but no natural move comes close to it here.`:`${side} to move. The engine's top choice is also the natural move here.${sacrifice?' No sound sacrifice found.':''}`);
        return;
      }
      show(best.move,'best','',info(best),`${side} to move. Arrow updates after the next move.${sacrifice?' No sound sacrifice found.':''}`);
    } catch(error) {
      if(requestId!==pending)return;
      $('tag').textContent='';$('move').style.color='';$('move').textContent='Analysis unavailable';status(`${error.message} Pause and enable the arrow to retry.`);
      if(/context invalidated/i.test(error.message)){dead=true;status('Extension updated. Refresh this page to reconnect.');}
    }
  }
  let drag=null;
  shadow.querySelector('header').addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;const r=$('panel').getBoundingClientRect();drag={x:e.clientX-r.left,y:e.clientY-r.top};e.currentTarget.setPointerCapture(e.pointerId);});
  shadow.querySelector('header').addEventListener('pointermove',e=>{if(!drag)return;Object.assign($('panel').style,{left:Math.max(0,Math.min(innerWidth-$('panel').offsetWidth,e.clientX-drag.x))+'px',top:Math.max(0,Math.min(innerHeight-60,e.clientY-drag.y))+'px',right:'auto',bottom:'auto'});});
  shadow.querySelector('header').addEventListener('pointerup',()=>{drag=null;});
  window.addEventListener('scroll',draw,true);window.addEventListener('resize',draw);
  let scheduled=false;
  const observer=new MutationObserver(()=>{if(scheduled)return;scheduled=true;setTimeout(()=>{scheduled=false;tick();},100);});
  function observe(){observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','data-fen','fen','data-turn']});}
  observe();
  let timer=setInterval(tick,350);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();else tick();});
  window.addEventListener('pagehide',()=>{cancel();observer.disconnect();clearInterval(timer);timer=null;});
  window.addEventListener('pageshow',()=>{if(!timer){observe();timer=setInterval(tick,350);tick();}});
  tick();
}
