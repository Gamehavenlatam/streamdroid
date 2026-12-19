'use strict';
const pad=$('#pad'), setup=$('#setup');
let deck, page, rev, lastApp, stats={}, menu=false, connected=false, hasPC=false, noteTimer;
const intro=$('#message').textContent;
function show(kind,msg){
  setup.hidden=false;
  $('#message').textContent=msg;
  $('#pair').hidden=kind!=='setup';
  $('#cancel').hidden=!['compare','connecting'].includes(kind);
  $('#resume').hidden=!connected;
  $('#code').hidden=kind!=='compare';
  $('#forget').hidden=!hasPC;
}
function notify(text,kind){
  const note=$('#note');
  clearTimeout(noteTimer);
  note.dataset.kind=kind;
  note.textContent=text;
  note.hidden=false;
  noteTimer=setTimeout(()=>note.hidden=true,2200);
}
function draw(p){
  page=p;
  renderDeck(pad,deck,p,{stats,page:draw,press:(t,key)=>{
    if(connected&&setup.hidden)Phone.press(t.id,key,rev);
  }});
  if(!p.items.length && deck.pages.length>1)notify(p.name+' · 좌우로 밀어 페이지 전환','page');
  else if($('#note').dataset.kind==='page')$('#note').hidden=true;
}
function reportSize(){if(connected)Phone.screen(pad.clientWidth,pad.clientHeight)}
window.addEventListener('resize',reportSize);
function backToSettings(){
  if(connected&&menu){menu=false;setup.hidden=true;return}
  menu=true;
  show('menu',connected?'PC에 연결되어 있습니다. PC에서 편집한 내용은 저장 즉시 이 화면에 반영됩니다.':intro);
  if(!connected)$('#pair').hidden=false;
}
function receive(raw){
  const m=JSON.parse(raw);
  if(typeof m.ip==='string')hasPC=!!m.ip;
  switch(m.type){
    case 'setup':
      connected=false;menu=false;releaseMedia(pad,new Set());pad.textContent='';$('#note').hidden=true;stats={};lastApp=null;show('setup',m.info||intro);break;
    case 'connecting':
      connected=false;
      if(!menu)show('connecting',m.info+' 연결 중…');
      break;
    case 'compare':
      show('compare','양쪽 코드가 같을 때만 PC에서 연결을 승인하세요.');
      $('#code').textContent=m.info.slice(0,4)+' '+m.info.slice(4);break;
    case 'deck':
      connected=hasPC=true;
      if(!menu)setup.hidden=true;else show('menu','PC에 연결되었습니다.');
      deck=m.deck;rev=m.rev;reportSize();
      draw(deck.pages.find(p=>page&&p.id===page.id)||deck.pages[0]);break;
    case 'stats':
      if(m.song&&stats.song&&!('cover' in m.song))m.song.cover=stats.song.cover;
      stats=m;updateStats(pad,stats);
      if(m.page && m.page!==lastApp && deck){
        const dest=deck.pages.find(p=>p.id===m.page);if(dest)draw(dest);
      }
      lastApp=m.page;break;
    case 'ack':{
      const n=Array.from(pad.children).find(x=>x.dataset.id===m.id);
      if(n){
        n.classList.add(m.ok?'good':'bad');
        setTimeout(()=>n.classList.remove('good','bad'),320);
      }
      if(!m.ok)notify('실행 실패 · PC의 버튼 설정을 확인하세요','error');
    }
  }
}
$('#pair').onsubmit=e=>{e.preventDefault();menu=false;$('#ip').blur();Phone.pair($('#ip').value.trim())};
$('#cancel').onclick=()=>{menu=true;Phone.cancel();show('setup',intro)};
$('#resume').onclick=()=>{menu=false;setup.hidden=true};
$('#exit').onclick=()=>Phone.exit();
$('#forget').onclick=()=>{menu=false;hasPC=false;page=deck=null;pad.textContent='';Phone.clear()};
let start;
pad.addEventListener('touchstart',e=>{start=e.touches[0]},{passive:true});
pad.addEventListener('touchend',e=>{
  if(!start||!page)return;
  const end=e.changedTouches[0], dx=end.clientX-start.clientX;
  if(Math.abs(dx)>65 && Math.abs(dx)>Math.abs(end.clientY-start.clientY)*2){
    e.preventDefault();
    const p=deck.pages;draw(p[(p.indexOf(page)+(dx>0?-1:1)+p.length)%p.length]);
  }
  start=null;
},{passive:false});
