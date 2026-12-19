'use strict';
const box=$('#canvas'), modal=$('#modal'), dialog=$('#dialogBody'), panel=$('#panel');
// Preserve the original wire kinds, including decks created by 0.1.0.
const kinds={button:['버튼','SquareMousePointer'],clock:['시계','Clock'],media:['재생 제어','Music2'],photo:['미디어','Video'],cpu:['CPU','Cpu'],gpu:['GPU','ChartNoAxesColumn'],ram:['RAM','MemoryStick'],tabs:['페이지 탭','PanelsTopLeft']};
function migrateLabels(d){
  for(const page of d.pages)for(const t of page.items){
    if(t.kind==='photo'&&t.label==='사진')t.label='미디어';
    if(t.kind==='media'&&t.label==='미디어')t.label='재생 제어';
  }
  return d;
}
const actionNames={hotkey:'단축키',launch:'프로그램 실행',open:'URL · 파일 · 폴더',media:'미디어 제어',text:'텍스트 입력',key:'키 반복',mouse:'마우스',sequence:'연속 동작'};
const mediaNames={play_pause:'재생 / 일시정지',previous:'이전 곡',next:'다음 곡',stop:'정지',volume_up:'음량 높이기',volume_down:'음량 낮추기',mute:'음소거'};
let deck,rev,page,selected,baseline,stats={},startup,mode='',snap=true,preview=false,drag,latest={},saving=false;
const undo=[],redo=[];
const uid=()=>crypto.randomUUID();
const btn=(name,g,fn,cls='button')=>{
  const b=el('button',cls);b.title=name;
  if(g)b.append(icon(g));
  if(cls!=='square')b.append(el('span','',name));
  b.onclick=fn;return b;
};
document.querySelectorAll('[data-icon]').forEach(b=>{
  b.prepend(icon(b.dataset.icon));if(b.title)b.setAttribute('aria-label',b.title);
});
function bind(id,fn){$('#'+id).onclick=fn}
let errTimer;
function error(msg){
  const n=$('#error');n.textContent=String(msg);n.hidden=false;
  (modal.open?modal:document.body).append(n);
  clearTimeout(errTimer);errTimer=setTimeout(()=>n.hidden=true,4800);
}
async function api(path,data){
  const r=await fetch('/api/'+path,{method:data?'POST':'GET',headers:{'X-StreamDroid':$('meta[name=session]').content,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
  if(!r.ok){
    const message=await r.text();let reason;
    try{reason=JSON.parse(message).error}catch{}
    throw Error(reason||(r.status===403?'PC 프로그램이 다시 시작됐습니다. 새로고침하세요.':'요청을 처리할 수 없습니다. 항목과 파일 크기를 확인하세요.'));
  }
  return r.json();
}
function snapshot(){return {data:JSON.stringify(deck),page:page.id,selected:selected?.id}}
function checkpoint(){
  const s=snapshot();if(undo.at(-1)?.data!==s.data)undo.push(s);
  if(undo.length>45)undo.shift();
  redo.length=0;
}
function refreshState(){
  $('#undo').disabled=!undo.length||preview;
  $('#redo').disabled=!redo.length||preview;
  $('#saved').textContent=baseline===JSON.stringify(deck)?'저장됨':'저장되지 않은 변경';
  $('#save').disabled=saving;
}
function restore(s){
  deck=JSON.parse(s.data);
  page=deck.pages.find(p=>p.id===s.page)||deck.pages[0];
  selected=page.items.find(t=>t.id===s.selected);draw();
}
function step(from,to){
  while(from.length && from.at(-1).data===JSON.stringify(deck))from.pop();
  if(!from.length)return refreshState();
  to.push(snapshot());restore(from.pop());
}
bind('undo',()=>step(undo,redo));bind('redo',()=>step(redo,undo));
async function save(){
  if(saving)return;
  const data=JSON.stringify(deck);
  saving=true;refreshState();
  try{
    const res=await api('save',{deck,rev});
    rev=res.rev;baseline=data;
    toast(latest.online?'휴대폰에 적용했습니다':'덱을 저장했습니다');
  }catch(e){error(e.message)}finally{saving=false;refreshState()}
}
bind('save',save);
window.addEventListener('beforeunload',e=>{if(deck&&JSON.stringify(deck)!==baseline){e.preventDefault();e.returnValue=''}});
function fit(){
  const stage=$('#stage'),style=getComputedStyle(stage);
  const aspect=latest.aspect/1000||2;
  const w=Math.min(stage.clientWidth-2*parseFloat(style.paddingLeft),(stage.clientHeight-2*parseFloat(style.paddingTop))*aspect);
  $('.frame').style.width=w+'px';$('.frame').style.height=w/aspect+'px';
}
new ResizeObserver(fit).observe($('#stage'));
function switchTo(p){page=p;selected=null;draw()}
function draw(){
  fit();
  const nav=$('#pages');nav.textContent='';
  deck.pages.forEach((p,i)=>{
    const b=btn(p.name,i===0?'Home':'PanelsTopLeft',()=>switchTo(p),'action');
    b.append(el('small','',String(i+1).padStart(2,'0')));b.classList.toggle('chosen',p===page);
    b.ondblclick=pageSettings;nav.append(b);
  });
  $('#rename').replaceChildren(el('span','',page.name),icon('ChevronDown'));
  $('#hint').lastChild.textContent=page.items.length
    ?(preview?'화면 확인용 · PC 동작은 실행되지 않습니다':'끌어서 이동 · 모서리로 크기 조절')
    :(preview?'휴대폰에서는 좌우로 밀어 페이지 전환':'항목 추가에서 버튼이나 위젯을 선택하세요');
  drawCanvas();layers();inspect();refreshState();
}
function drawCanvas(){
  renderDeck(box,deck,page,{stats,edit:preview?null:editable,page:switchTo,press:(t)=>toast(t.label+' · 미리보기')});
}
function layers(){
  const list=$('#list'),scroll=list.scrollTop;
  list.textContent='';$('#count').textContent=page.items.length;
  page.items.slice().reverse().forEach(t=>{
    const b=btn(t.label||kinds[t.kind][0],t.kind==='button'?t.icon:kinds[t.kind][1],()=>{
      if(preview)togglePreview();select(t);
    },'action');
    b.dataset.id=t.id;
    b.classList.toggle('chosen',selected===t);list.append(b);
  });
  list.scrollTop=scroll;
}
function mark(n,on){
  n.classList.toggle('selected',on);
  n.querySelectorAll('.handle').forEach(h=>h.remove());
  if(on)for(const d of ['nw','ne','sw','se']){
    const h=el('i','handle '+d);h.dataset.dir=d;n.append(h);
  }
}
function select(t){
  if(t===selected)return;
  selected=t;box.querySelectorAll('.tile').forEach(n=>mark(n,n.dataset.id===t?.id));
  layers();inspect();
}
function editable(n,t){
  mark(n,t===selected);n.tabIndex=0;n.setAttribute('role','button');
  n.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(t)}};
  n.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    e.preventDefault();
    const dir=e.target.dataset.dir||'';
    select(t);n.focus({preventScroll:true});n.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,t,n,dir,x:e.clientX,y:e.clientY,start:{...t},moved:false};
  };
}
const clamp=(x,min,max)=>Math.max(min,Math.min(x,max));
function keep(t){
  t.w=clamp(Math.round(t.w),40,1000);
  t.h=clamp(Math.round(t.h),40,600);
  t.x=clamp(Math.round(t.x),0,1000-t.w);
  t.y=clamp(Math.round(t.y),0,600-t.h);
}
box.onpointerdown=e=>{if(e.target===box)select(null)};
window.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const {t,n,dir,start:s}=drag;
  const dx=(e.clientX-drag.x)*1000/box.clientWidth,dy=(e.clientY-drag.y)*600/box.clientHeight;
  if(!drag.moved && Math.hypot(dx,dy)<3)return;
  if(!drag.moved){checkpoint();drag.moved=true}
  const align=snap&&!e.altKey;
  box.classList.toggle('draggrid',align);
  function alignTo(value,axis,edge,size){
    if(!align)return Math.round(value);
    const points=[0,axis==='x'?1000:600];
    for(const other of page.items)if(other!==t)points.push(other[axis],other[axis]+other[edge]);
    const options=[Math.round(value/50)*50];
    for(const p of points)options.push(p,p-size);
    const best=options.reduce((a,b)=>Math.abs(b-value)<Math.abs(a-value)?b:a);
    return Math.abs(best-value)<=11?best:Math.round(value);
  }
  const X=(x,w=0)=>alignTo(x,'x','w',w), Y=(y,h=0)=>alignTo(y,'y','h',h);
  if(!dir){
    t.x=X(s.x+dx,s.w);t.y=Y(s.y+dy,s.h);
  }else{
    if(dir.includes('e'))t.w=clamp(X(s.x+s.w+dx)-s.x,40,1000-s.x);
    if(dir.includes('s'))t.h=clamp(Y(s.y+s.h+dy)-s.y,40,600-s.y);
    if(dir.includes('w')){t.x=clamp(X(s.x+dx),0,s.x+s.w-40);t.w=s.x+s.w-t.x}
    if(dir.includes('n')){t.y=clamp(Y(s.y+dy),0,s.y+s.h-40);t.h=s.y+s.h-t.y}
  }
  keep(t);place(n,t,box);updateCoords();
});
function updateCoords(){
  if(!selected)return;
  for(const key of ['x','y','w','h']){
    const input=$('#pos-'+key);if(input)input.value=selected[key];
  }
  $('#dimensions').textContent=selected.w+' × '+selected.h;
}
function release(e){
  if(drag?.id!==e.pointerId)return;
  drag=null;box.classList.remove('draggrid');refreshState();
}
window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);
bind('snap',()=>{$('#snap').setAttribute('aria-pressed',snap=!snap)});
bind('expand',()=>{const full=document.body.classList.toggle('full');$('#expand').replaceChildren(icon(full?'Minimize':'Maximize'))});
function togglePreview(){
  selected=null;preview=!preview;
  $('#preview').setAttribute('aria-pressed',preview);
  $('#preview').replaceChildren(icon(preview?'Pencil':'Eye'),preview?'편집으로':'미리보기');
  draw();
}
bind('preview',togglePreview);
function add(t){
  if(page.items.length>=100)return error('페이지당 최대 100개까지 배치할 수 있습니다.');
  if(preview)togglePreview();
  checkpoint();
  let found=false;
  for(let y=0;y<=600-t.h&&!found;y+=10){
    for(let x=0;x<=1000-t.w;x+=10){
      if(!page.items.some(o=>x<o.x+o.w&&x+t.w>o.x&&y<o.y+o.h&&y+t.h>o.y)){
        t.x=x;t.y=y;found=true;break;
      }
    }
  }
  if(!found){
    t.x=Math.round((1000-t.w)/2);t.y=Math.round((600-t.h)/2);
    toast('빈 공간이 없어 중앙에 추가했습니다');
  }
  page.items.push(t);selected=t;draw();
}
for(const [kind,[label,g]] of Object.entries(kinds)){
  $('#add').append(btn(label,g,()=>{
    const large=['photo','media','clock'].includes(kind);
    const t={id:uid(),kind,label,icon:g,w:large||kind==='tabs'?330:110,h:large?200:120,color:kind==='clock'?'#384583':kind==='photo'?'#573875':'#282b3b',tint:kind==='tabs'?'#6957df':'#c9c1ff',image:''};
    if(kind==='button'){t.label='새 버튼';t.action={kind:'hotkey',keys:['ctrl','s']}}
    add(t);
  },'action'));
}
function duplicate(){if(selected)add({...structuredClone(selected),id:uid()})}
function remove(){
  if(!selected)return;
  checkpoint();const old=undo.at(-1);
  page.items.splice(page.items.indexOf(selected),1);selected=null;draw();
  const after=JSON.stringify(deck);
  toast('항목을 삭제했습니다',()=>{
    if(JSON.stringify(deck)!==after){error('이후 편집은 Ctrl+Z로 되돌리세요.');return false}
    checkpoint();restore(old);return true;
  });
}
function order(top){
  checkpoint();page.items.splice(page.items.indexOf(selected),1);
  if(top)page.items.push(selected);else page.items.unshift(selected);draw();
}
document.addEventListener('keydown',e=>{
  if(!deck||modal.open)return;
  const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
  if(mod&&key==='s'){e.preventDefault();save();return}
  if(e.target.closest('input,textarea,select')||drag)return;
  if(key==='escape'){if(preview)togglePreview();else if(document.body.classList.contains('full'))$('#expand').click();else select(null);return}
  if(preview)return;
  if(mod&&(key==='z'||key==='y')){
    e.preventDefault();$(key==='y'||e.shiftKey?'#redo':'#undo').click();return;
  }
  if(!selected)return;
  if(mod&&key==='d'){e.preventDefault();duplicate()}
  if(key==='delete'){e.preventDefault();remove()}
  if(key.startsWith('arrow')){
    e.preventDefault();if(!e.repeat)checkpoint();
    const x=key==='arrowright'?1:key==='arrowleft'?-1:0,y=key==='arrowup'?-1:key==='arrowdown'?1:0;
    const d=e.shiftKey?10:1;
    selected.x+=x*d;selected.y+=y*d;keep(selected);box.reflow();updateCoords();refreshState();
  }
});


function section(title){
  const s=el('section');if(title)s.append(el('h3','',title));panel.append(s);return s;
}
function field(parent,title,value,fn,type='text',options=null){
  const label=el('label','field',title);
  const control=el(type==='select'?'select':type==='textarea'?'textarea':'input');
  if(type==='select'){
    for(const [v,text] of Object.entries(options))control.add(new Option(text,v));
  }else if(type!=='textarea')control.type=type;
  control.value=value;
  const commit=['select','number'].includes(type);
  if(fn){
    let started=false;
    control.onblur=()=>{started=false};
    control[commit?'onchange':'oninput']=()=>{
      if(!started)checkpoint();
      started=true;fn(type==='number'?control.valueAsNumber||0:control.value);
      refreshState();
    };
  }
  label.append(control);parent.append(label);return control;
}
function fields(parent){const f=el('div','fields');parent.append(f);return f}
function bar(parent,...buttons){const b=el('div','actionbar');b.append(...buttons);parent.append(b)}
function range(parent,name,prop,max){
  const l=el('div','row'),v=el('small','',deck[prop]+' px');
  l.append(el('span','',name),v);
  const r=field(parent,'',deck[prop],x=>{deck[prop]=+x;v.textContent=x+' px';drawCanvas()},'range');
  r.min=0;r.max=max;r.value=deck[prop];r.parentNode.prepend(l);
}
const maxMediaSize=100*1024*1024;
async function uploadMedia(file){
  if(!file.size||file.size>maxMediaSize)throw Error('파일당 최대 100 MB까지 지원합니다.');
  const res=await fetch('/api/media',{method:'POST',headers:{'X-StreamDroid':$('meta[name=session]').content,'Content-Type':'application/octet-stream'},body:file});
  if(!res.ok)throw Error((await res.json().catch(()=>({}))).error||'미디어를 저장할 수 없습니다.');
  return (await res.json()).id;
}
async function mediaPicker(t){
  const input=el('input');input.type='file';input.accept='.jpg,.jpeg,.png,.gif,.webp,.mp4,.webm';
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    const label=$('#pickMedia span');
    if(label)label.textContent='불러오는 중…';
    const video=/\.(mp4|webm)$/i.test(file.name);
    const test=el(video?'video':'img'), url=URL.createObjectURL(file);
    try{
      if(file.size>maxMediaSize)throw Error('파일당 최대 100 MB까지 지원합니다.');
      await new Promise((resolve,reject)=>{
        test[video?'onloadeddata':'onload']=resolve;
        test.onerror=()=>reject(Error(video?'재생할 수 없는 동영상입니다. H.264 MP4 또는 WebM으로 시도하세요.':'지원하는 이미지 파일을 선택하세요.'));
        if(video){test.muted=true;test.preload='auto'}
        test.src=url;
      });
      const id=await uploadMedia(file);
      if(!deck.pages.some(p=>p.items.includes(t)))return;
      checkpoint();t.image='asset:'+id;draw();
    }catch(e){error(e.message)}
    finally{
      test.onerror=null;test.removeAttribute('src');if(video)test.load();
      URL.revokeObjectURL(url);
      if(label)label.textContent='미디어 선택';
    }
  };
  input.click();
}
function imagePicker(t){
  const f=el('input');f.type='file';f.accept='image/jpeg,image/webp,image/png';
  f.onchange=async()=>{
    try{
      if(!f.files[0])return;
      const bmp=await createImageBitmap(f.files[0]);
      const cv=el('canvas'),scale=Math.min(1,196/Math.max(bmp.width,bmp.height));
      cv.width=Math.max(1,Math.round(bmp.width*scale));cv.height=Math.max(1,Math.round(bmp.height*scale));
      const ctx=cv.getContext('2d');
      ctx.fillStyle=t.color;ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(bmp,0,0,cv.width,cv.height);bmp.close();
      checkpoint();t.image=cv.toDataURL('image/jpeg',.86);draw();
    }catch{error('지원하는 이미지 파일을 선택하세요.')}
  };
  f.click();
}
function chooseAction(kind){
  return {hotkey:{kind,keys:['ctrl','s']},key:{kind,key:'enter',repeat:1},text:{kind,text:''},open:{kind,target:'https://'},launch:{kind,path:'',args:[]},media:{kind,key:'play_pause'},mouse:{kind,action:'click',x:0,y:0,dy:1},sequence:{kind,steps:[{kind:'hotkey',keys:['ctrl','c']},{kind:'hotkey',keys:['ctrl','v'],delayMs:200}]}}[kind];
}

function actionEditor(t){
  const s=section('실행 동작'),a=t.action;
  field(s,'종류',a.kind,kind=>{t.action=chooseAction(kind);inspect()},'select',actionNames);
  if(a.kind==='hotkey'){
    const name=k=>({meta:'Win',ctrl:'Ctrl',alt:'Alt',shift:'Shift'}[k]||k.toUpperCase());
    const desc=()=>a.keys.map(name).join(' + ');
    const input=field(s,'키 조합',desc(),v=>{a.keys=v.toLowerCase().split('+').map(x=>x.trim().replace(/^win$/,'meta')).filter(Boolean)});
    input.onkeydown=e=>{
      if(['Control','Shift','Meta','Alt','Tab'].includes(e.key))return;
      if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey)return;
      const k=({ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',' ':'space'}[e.key]||e.code.replace(/^Key|^Digit/,'')).toLowerCase();
      e.preventDefault();checkpoint();
      a.keys=[e.ctrlKey&&'ctrl',e.altKey&&'alt',e.shiftKey&&'shift',e.metaKey&&'meta',k].filter(Boolean);
      input.value=desc();refreshState();
    };
    s.append(el('p','help','키 조합을 누르거나 Win + Shift + S처럼 입력하세요.'));
  }
  if(a.kind==='open')field(s,'URL 또는 전체 경로',a.target,v=>a.target=v);
  if(a.kind==='launch'){
    field(s,'실행 파일 경로',a.path,v=>a.path=v.trim().replace(/^"|"$/g,'')).placeholder='C:\\Windows\\System32\\calc.exe';
    field(s,'실행 인수 · 한 줄에 하나',(a.args||[]).join('\n'),v=>a.args=v?v.split('\n'):[],'textarea');
  }
  if(a.kind==='media')field(s,'미디어 키',a.key,v=>a.key=v,'select',mediaNames);
  if(a.kind==='text')field(s,'입력할 문구',a.text,v=>a.text=v,'textarea');
  if(a.kind==='key'){
    field(s,'키 이름',a.key,v=>a.key=v.toLowerCase());
    field(s,'반복 횟수',a.repeat,v=>a.repeat=clamp(v,1,100),'number');
  }
  if(a.kind==='mouse'){
    field(s,'마우스 동작',a.action,v=>{a.action=v;inspect()},'select',{click:'왼쪽 클릭',right_click:'오른쪽 클릭',move:'포인터 이동',scroll:'스크롤'});
    for(const k of a.action==='move'?['x','y']:a.action==='scroll'?['dy']:[])field(s,k==='dy'?'스크롤 양':k.toUpperCase(),a[k]||0,v=>a[k]=v,'number');
  }
  if(a.kind==='sequence'){
    const area=field(s,'순서 · JSON 배열',typeof a.steps==='string'?a.steps:JSON.stringify(a.steps,null,2),v=>{
      try{a.steps=JSON.parse(v);area.style.borderColor=''}catch{a.steps=v;area.style.borderColor='var(--danger)'}
    },'textarea');area.rows=8;
    s.append(el('p','help','delayMs로 각 동작 앞의 대기 시간(ms)을 지정합니다. 명령 실행은 지원하지 않습니다.'));
  }
}
function inspect(){
  panel.textContent='';
  const t=selected;
  $('#unselect').hidden=!t;
  $('#inspectTitle').textContent=t?kinds[t.kind][0]+' 속성':'덱 설정';
  $('#dimensions').textContent='1000 × 600';
  if(!t){
    let s=section('레이아웃');
    field(s,'배경색',deck.bg,x=>{deck.bg=x;drawCanvas()},'color');
    range(s,'버튼 간격','gap',24);
    range(s,'모서리 둥글기','radius',42);
    s=section('현재 페이지');
    bar(s,btn('페이지 설정','SlidersHorizontal',pageSettings));
    s.append(el('p','help',page.app?'자동 전환 · '+page.app:'실행 중인 앱에 맞춰 휴대폰 페이지를 자동으로 전환할 수 있습니다.'));
    s=section('편집 단축키');
    for(const [key,label] of [['방향키','1 단위 이동'],['Shift + 방향키','10 단위 이동'],['Alt + 드래그','격자 무시'],['Ctrl + D','선택 항목 복제'],['Delete','선택 항목 삭제'],['Ctrl + S','저장 및 적용']]){
      const d=el('div','row help');d.append(el('span','',label),el('b','',key));s.append(d);
    }
    return;
  }
  let s=section('');
  field(s,t.kind==='button'||['cpu','gpu','ram'].includes(t.kind)?'버튼 이름':'레이어 이름',t.label,x=>{t.label=x;drawCanvas();layers()}).maxLength=48;
  s=section('위치와 크기');
  for(const [k1,k2] of [['x','y'],['w','h']]){
    const pair=fields(s);
    for(const k of [k1,k2]){
      const i=field(pair,({x:'X',y:'Y',w:'너비',h:'높이'})[k],t[k],x=>{t[k]=x;keep(t);box.reflow();updateCoords()},'number');
      i.id='pos-'+k;i.min=['x','y'].includes(k)?0:40;i.max=['x','w'].includes(k)?1000:600;
    }
  }
  updateCoords();
  if(t.kind==='button')actionEditor(t);
  if(t.kind==='photo'){
    s=section('미디어 파일');
    const pick=btn(t.image?'미디어 교체':'미디어 선택','Upload',()=>mediaPicker(t));pick.id='pickMedia';
    const clear=btn('미디어 지우기','X',()=>{checkpoint();t.image='';draw()},'square');
    clear.hidden=!t.image;bar(s,pick,clear);
    s.append(el('p','help','JPG · PNG · GIF · WebP(움직이는 이미지 포함) · MP4 · WebM / 최대 100 MB'));
    if(t.image){
      const format=t.image.startsWith('asset:')?t.image.split('.').pop().toUpperCase():'JPG';
      const mode=el('p','help',format+(['MP4','WEBM'].includes(format)?' · 음소거 반복 재생':''));
      mode.style.marginBottom='12px';s.append(mode);
      field(s,'화면 맞춤',t.fit||'cover',x=>{t.fit=x;drawCanvas()},'select',{cover:'가득 채우기',contain:'전체 보기',fill:'크기에 맞춰 늘이기'});
    }
  }
  s=section('스타일');
  const pair=fields(s);
  for(const [k,name] of [['color','배경색'],['tint','강조색']]){
    if(k==='tint'&&t.kind==='photo')continue;
    field(pair,name,t[k],x=>{t[k]=x;drawCanvas()},'color');
  }
  const palette=el('div','palette');
  for(const c of ['#262935','#3a3d55','#334e69','#21564e','#5a406b','#81394d','#614de3']){
    const b=btn(c,null,()=>{checkpoint();t.color=c;draw()},'square');
    b.className='swatch'+(c===t.color?' chosen':'');b.style.background=c;palette.append(b);
  }
  s.append(palette);
  if(t.kind==='button'){
    const row=el('div','actionbar');row.style.marginTop='14px';
    row.append(btn('아이콘 업로드','Image',()=>imagePicker(t)));
    if(t.image)row.append(btn('지우기','X',()=>{checkpoint();t.image='';draw()},'square'));
    s.append(row);
  }
  if(t.kind==='button'){
    const glyphs=el('div','glyphs');
    for(const g of Object.keys(icons)){
      const b=btn(g,g,()=>{checkpoint();t.icon=g;t.image='';drawCanvas();layers();refreshState();glyphs.querySelector('.chosen')?.classList.remove('chosen');b.classList.add('chosen')},'square');
      if(g===t.icon&&!t.image)b.classList.add('chosen');glyphs.append(b);
    }
    s.append(glyphs);
  }
  s=section('레이어');
  bar(s,btn('맨 앞으로','ArrowUpToLine',()=>order(true)),btn('맨 뒤로','ArrowDownToLine',()=>order(false)));
  const more=el('div','actionbar');more.style.marginTop='8px';
  more.append(btn('복제','Copy',duplicate),btn('삭제','Trash2',remove,'button danger'));s.append(more);
}
bind('unselect',()=>select(null));
function openDialog(kind,title){
  mode=kind;dialog.textContent='';$('#modal h1').textContent=title;
  if(!modal.open)modal.showModal();
}
bind('close',()=>modal.close());
modal.onclose=()=>{if(mode==='pair')api('control',{op:'close'}).catch(()=>{});mode=''};
function pageSettings(){
  openDialog('page','페이지 설정');
  const title=field(dialog,'페이지 이름',page.name);title.maxLength=22;
  const app=field(dialog,'자동 전환할 프로그램',page.app||'');app.placeholder='예) steam.exe, game.exe';
  dialog.append(el('p','', '앞에 열려 있는 프로그램의 파일 이름을 쉼표로 구분해 입력하세요. 비워두면 수동으로 전환합니다.'));
  const del=btn('페이지 삭제','Trash2',()=>{
    if(!confirm('이 페이지의 모든 항목을 삭제할까요?'))return;
    checkpoint();deck.pages.splice(deck.pages.indexOf(page),1);modal.close();switchTo(deck.pages[0]);
  },'button danger');del.disabled=deck.pages.length<2;
  bar(dialog,del,btn('적용','Check',()=>{
    if(!title.value.trim())return error('페이지 이름을 입력하세요.');
    checkpoint();page.name=title.value.trim();page.app=app.value.trim();modal.close();draw();
  },'button primary'));
}
bind('rename',pageSettings);
bind('newPage',()=>{
  if(deck.pages.length>=16)return error('최대 16개까지 추가할 수 있습니다.');
  checkpoint();
  let number=1;
  while(deck.pages.some(p=>p.name==='New '+number))number++;
  const p={id:uid(),name:'New '+number,app:'',items:[]};
  deck.pages.push(p);switchTo(p);pageSettings();
});
bind('theme',()=>{
  const light=document.documentElement.dataset.theme!=='light';
  document.documentElement.dataset.theme=light?'light':'dark';
  $('#theme').replaceChildren(icon(light?'Moon':'Sun'));localStorage.setItem('theme',document.documentElement.dataset.theme);
});
if(localStorage.getItem('theme')==='light')$('#theme').click();
// With media, keep the JSON manifest small and append each original file once.
// The fixed prefix is SD02 followed by eight hexadecimal digits (manifest byte size).
function mediaIds(d){
  return [...new Set(d.pages.flatMap(p=>p.items).map(t=>t.image||'')
    .filter(x=>x.startsWith('asset:')).map(x=>x.slice(6)))];
}
async function exportBackup(){
  try{
    const d=structuredClone(deck),ids=mediaIds(d);
    let file;
    if(!ids.length)file=new Blob([JSON.stringify(d)],{type:'application/json'});
    else{
      const assets=[],blobs=[];
      for(const id of ids){
        const blob=await mediaBlob(id);
        blobs.push(blob);assets.push([id,blob.size]);
      }
      const manifest=new Blob([JSON.stringify({deck:d,assets})]);
      file=new Blob(['SD02'+manifest.size.toString(16).padStart(8,'0'),manifest,...blobs],{type:'application/octet-stream'});
    }
    const a=el('a');a.download=ids.length?'backup.streamdroid':'streamdroid.json';
    a.href=URL.createObjectURL(file);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }catch(e){error(e.message)}
}
async function readBackup(file){
  const header=await file.slice(0,12).text();
  if(!/^SD02[0-9a-f]{8}$/.test(header)){
    if(file.size>6000000)throw Error();
    return {deck:JSON.parse(await file.text()),assets:[],offset:0};
  }
  const offset=12+parseInt(header.slice(4),16);
  if(offset>6000000||offset>file.size)throw Error();
  const {deck:d,assets}=JSON.parse(await file.slice(12,offset).text());
  const needed=new Set(mediaIds(d));
  let end=offset;
  for(const [id,size] of assets){
    if(!needed.delete(id)||!mediaPattern.test(id)||!Number.isInteger(size)||size<=0||size>maxMediaSize)throw Error();
    end+=size;
  }
  if(needed.size||end!==file.size)throw Error();
  return {deck:d,assets,offset};
}
bind('options',()=>{
  openDialog('options','설정 및 백업');
  const l=el('label','row','Windows 로그인 시 트레이에서 시작');
  const check=el('input');check.type='checkbox';check.checked=startup;
  check.onchange=async()=>{
    try{await api('control',{op:'startup',enabled:check.checked});startup=check.checked}
    catch(e){check.checked=startup;error(e.message)}
  };
  l.append(check);dialog.append(l);
  bar(dialog,btn('백업 내보내기','FileDown',exportBackup),btn('백업 불러오기','FileUp',()=>$('#load').click()));
  dialog.append(el('p','', '미디어가 있으면 원본을 담은 .streamdroid 파일로, 없으면 JSON으로 저장됩니다. 백업에는 실행 경로와 입력 문구가 포함됩니다. 신뢰하는 백업만 사용하세요.'));
  dialog.append(btn('기본 배치 불러오기','RotateCcw',async()=>{
    if(!confirm('전체 덱을 기본 배치로 바꿀까요? New 1에는 기본 항목이 있고 New 2와 New 3은 비어 있습니다. 저장해야 휴대폰에 적용됩니다.'))return;
    try{
      const starter=await api('default');
      checkpoint();deck=starter;modal.close();switchTo(deck.pages[0]);
      if(preview)togglePreview();
    }catch(e){error(e.message)}
  }));
});
$('#load').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
    const {deck:d,assets,offset}=await readBackup(f);
    if(!Array.isArray(d.pages)||!d.pages.length||!d.pages.every(p=>Array.isArray(p.items)&&p.items.every(t=>Object.hasOwn(kinds,t.kind)&&typeof t.id==='string'&&typeof t.label==='string'&&(t.kind!=='button'||Object.hasOwn(actionNames,t.action.kind)))))throw Error();
    if(!confirm('현재 편집 내용을 이 백업으로 바꿀까요? 저장하면 휴대폰에 적용됩니다.'))return;
    let pos=offset;
    for(const [id,size] of assets){
      if(await uploadMedia(f.slice(pos,pos+size))!==id)throw Error();
      pos+=size;
    }
    checkpoint();deck=migrateLabels(d);modal.close();switchTo(deck.pages[0]);
  }catch{error('StreamDroid 백업 파일을 선택하세요.')}
};


let pendingKey='';
async function request(op,id){
  try{await api('control',{op,id});await poll()}catch(e){error(e.message)}
}
function pairView(){
  const {online,paired,remaining,pending,ips,listening}=latest;
  const key=JSON.stringify([online,paired,remaining>0,pending?.id,ips,listening]);
  if(pendingKey===key){if($('#seconds'))$('#seconds').textContent=remaining+'초 남음';return}
  pendingKey=key;
  dialog.textContent='';
  if(!listening){
    dialog.append(el('p','','휴대폰 연결 포트 48156을 열 수 없습니다. 다른 프로그램을 확인하고 다시 시작하세요.'));return;
  }
  if(pending){
    dialog.append(el('p','',pending.ip+'에서 연결을 요청했습니다. 두 화면의 코드가 일치할 때만 승인하세요.'),el('div','code',pending.code.slice(0,4)+' '+pending.code.slice(4)));
    if(paired)dialog.append(el('p','','기존 휴대폰의 연결은 해제됩니다.'));
    bar(dialog,btn('거절','X',()=>request('deny',pending.id)),btn('연결 승인','Check',async()=>{
      await request('approve',pending.id);
    },'button primary'));
  }else if(remaining>0){
    dialog.append(el('p','','1. 같은 네트워크의 휴대폰에서 StreamDroid를 여세요.'),el('p','','2. 아래 PC 주소 중 휴대폰과 같은 네트워크의 주소를 입력하세요.'),el('div','ip',ips.join('\n')||'네트워크 연결을 확인하세요.'),el('p','','3. 휴대폰과 PC의 코드를 비교하고 PC에서 승인하세요.'));
    const n=el('p','',remaining+'초 남음');n.id='seconds';dialog.append(n);
  }else{
    dialog.append(el('p','',online?'휴대폰에 연결되어 있습니다. 저장한 변경 사항은 바로 반영됩니다.':paired?'페어링된 휴대폰이 오프라인입니다. 휴대폰에서 앱을 열면 자동으로 연결됩니다.':'연결하려면 PC에서 연결 대기를 시작하세요.'));
    if(paired)dialog.append(btn('연결 해제','X',async()=>{
      if(confirm('현재 휴대폰의 PC 제어 권한을 해제할까요?'))await request('revoke');
    },'button danger'));
    dialog.append(btn(paired?'다른 휴대폰 연결':'연결 대기 시작','Smartphone',()=>request('arm'),'button primary'));
  }
}
bind('connect',async()=>{
  pendingKey='';openDialog('pair','휴대폰 연결');
  if(!latest.paired&&!latest.remaining)await request('arm');else pairView();
});
let pollCounter=0;
async function poll(){
  const turn=++pollCounter;
  try{
    const data=await api('status');
    if(turn!==pollCounter)return;
    const resized=data.aspect!==latest.aspect;
    latest=data;stats=data.stats;updateStats(box,stats);if(resized)fit();
    $('#connect span').textContent=latest.online?'연결됨':latest.paired?'오프라인':'휴대폰 연결';
    $('#connect').classList.toggle('online',latest.online);
    if(mode==='pair')pairView();
  }catch{$('#connect span').textContent='PC 연결 끊김';$('#connect').classList.remove('online')}
}
async function start(){
  const data=await api('editor');
  deck=migrateLabels(data.deck);rev=data.rev;startup=data.startup;
  $('#dry').hidden=!data.dry;baseline=JSON.stringify(deck);
  page=deck.pages[0];draw();
  await poll();setInterval(poll,1100);
}
start().catch(e=>error(e.message));
