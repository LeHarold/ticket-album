const ticketStyles={
 classic:['原票風格','#fff3d9','#263d42'],
 vintage:['復古硬票','#f3ddac','#6c3d2b'],
 blue:['藍色磁票','#d9eefa','#163e61'],
 red:['紅色紙票','#f8e2df','#81362e'],
 midnight:['午夜紫','#3b2758','#fff0ff'],
 minimal:['極簡黑白','#f6f5f1','#262626']
};
const collectionKinds=['台鐵','高鐵','捷運','飛機','公車','電影','演出','景點','其他'];
const transportLabel=t=>t.kind==='其他'&&t.transportName?t.transportName:t.kind;
const eventKinds=new Set(['電影','演出','景點']);
const regionOrder={
 臺灣:['基隆','臺北','新北','桃園','新竹','宜蘭','苗栗','臺中','彰化','花蓮','南投','雲林','嘉義','臺南','臺東','高雄','屏東','澎湖','金門','連江'],
 日本:['北海道','青森','岩手','秋田','宮城','山形','新潟','福島','富山','石川','長野','栃木','群馬','茨城','福井','埼玉','東京','山梨','千葉','鳥取','岐阜','神奈川','島根','滋賀','京都','愛知','靜岡','兵庫','大阪','岡山','三重','廣島','奈良','香川','山口','德島','和歌山','愛媛','福岡','高知','佐賀','大分','長崎','熊本','宮崎','鹿兒島','沖繩']
};
function normalizedRegion(value){
 return value.replaceAll('台','臺').replaceAll('静','靜').replaceAll('広','廣').replace(/(?:縣|県|市|府|都)$/,'');
}
function compareRegions(country,a,b){
 const nameA=normalizedRegion(a),nameB=normalizedRegion(b);
 const taiwan=['臺灣','台灣','Taiwan','TW'].includes(country);
 const order=taiwan?regionOrder.臺灣:regionOrder[country]||regionOrder[country==='Japan'?'日本':''];
 const rank=name=>order?.indexOf(name)>=0?order.indexOf(name):Infinity;
 const difference=rank(nameA)-rank(nameB);
 return (Number.isNaN(difference)?0:difference)||a.localeCompare(b,'zh-Hant');
}
const ticketTitle=t=>t.title||[t.from,t.to].filter(Boolean).join(' → ')||'未命名票根';
function decorateTicket(node,t){
 if(t.template&&t.template!=='classic'){
  const style=ticketStyles[t.template]||ticketStyles.classic;
  node.style.setProperty('--paper',t.paper||style[1]);
  node.style.setProperty('--print',t.ink||style[2]);
  node.dataset.custom='true';
 }
 if(t.cover){
  const img=el('img');img.className='ticket-cover';img.alt='';img.src=t.cover;
  node.prepend(img);
 }
}
let calendarMonth='';
let calendarPreviewObserver;
function calendarPreview(ticket,observer){
 const frame=el('div',null,'calendar-preview');
 frame.dataset.kind=ticket.kind;
 frame.setAttribute('aria-hidden','true');
 const paper=card(ticket,false);
 paper.setAttribute('aria-hidden','true');
 frame.append(paper);
 observer.observe(frame);
 observer.observe(paper);
 return frame;
}
function calendarDayTickets(date,rows){
 const body=openAlbumDialog(date+' 的票根');
 if(!rows.length){body.append(el('p','這天沒有收藏的票根。'));return}
 const list=el('div',null,'calendar-day-list');
 for(const ticket of rows){
  const preview=card(ticket);
  preview.onclick=()=>editor('',ticket,ticket);
  preview.setAttribute('aria-label','編輯 '+ticket.kind+' '+ticketTitle(ticket));
  list.append(preview);
 }
 body.append(list);
}
function fitCalendarPreview(frame){
 const paper=frame?.firstElementChild;
 if(!paper||!frame.clientWidth||!paper.offsetHeight)return;
 const scale=Math.min((frame.clientWidth-4)/paper.offsetWidth,(frame.clientHeight-4)/paper.offsetHeight,1);
 paper.style.transform='translateX(-50%) scale('+scale+')';
}
function calendar(body){
 calendarPreviewObserver?.disconnect();
 const controls=el('div',null,'calendar-toolbar'),view=el('div',null,'calendar-scroll');
 const title=el('h1','Calendar');title.lang='en';title.setAttribute('aria-live','polite');
 const header=el('div',null,'calendar-header');header.append(title,controls);
 body.replaceChildren(header);
 const months=[...new Set(activeTickets().map(t=>t.date.slice(0,7)))].sort().reverse();
 if(!months.length){body.append(el('p','收藏一張票後，就能在這裡回顧。'));return}
 const current=new URL(location.href).searchParams.get('month')||'';
 let month=calendarMonth||(/^\d{4}-(0[1-9]|1[0-2])$/.test(current)?current:months[0]);
 const changeMonth=delta=>{
  const date=new Date(month+'-01T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+delta);
  month=date.toISOString().slice(0,7);draw();
 };
 let gesture=null,ignoreClickUntil=0;
 view.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0)return;
  gesture={id:event.pointerId,x:event.clientX,y:event.clientY,horizontal:false};
 });
 view.addEventListener('pointermove',event=>{
  if(!gesture||gesture.id!==event.pointerId||gesture.horizontal)return;
  const x=Math.abs(event.clientX-gesture.x),y=Math.abs(event.clientY-gesture.y);
  if(y>14&&y>x){gesture=null;return}
  if(x>14&&x>y*1.3){
   gesture.horizontal=true;
   view.classList.add('is-swiping');
   view.setPointerCapture(event.pointerId);
  }
 });
 function finishGesture(event,cancelled){
  if(!gesture||gesture.id!==event.pointerId)return;
  const movement=event.clientX-gesture.x;
  const horizontal=gesture.horizontal;
  gesture=null;
  view.classList.remove('is-swiping');
  if(cancelled||!horizontal)return;
  ignoreClickUntil=performance.now()+350;
  if(Math.abs(movement)>=45)changeMonth(movement<0?1:-1);
 }
 view.addEventListener('pointerup',event=>finishGesture(event,false));
 view.addEventListener('pointercancel',event=>finishGesture(event,true));
 view.addEventListener('click',event=>{
  if(event.detail===0||performance.now()>ignoreClickUntil)return;
  event.preventDefault();event.stopPropagation();
 },true);
 function draw(){
  calendarPreviewObserver?.disconnect();
  calendarPreviewObserver=new ResizeObserver(entries=>{
   for(const {target} of entries)fitCalendarPreview(target.closest('.calendar-preview'));
  });
  calendarMonth=month;
  title.textContent=new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
  const rows=activeTickets().filter(t=>t.date.startsWith(month+'-')).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')));
  const previous=button('‹',()=>changeMonth(-1)),next=button('›',()=>changeMonth(1));
  previous.setAttribute('aria-label',navText('上個月','Previous month'));next.setAttribute('aria-label',navText('下個月','Next month'));
  const dates=[...new Set([month,...months])].sort().reverse();
  const picker=filter('跳到月份',dates.map(m=>[m,m]),month,m=>{month=m;draw()}).querySelector('select');
  picker.setAttribute('aria-label',navText('跳至月份','Jump to month'));
  const navigation=el('div',null,'calendar-navigation');navigation.append(previous,picker,next);
  controls.lang='en';
  controls.replaceChildren(navigation,button(navText('匯出海報','Export Poster'),()=>poster(rows,month+' 票根回顧')));
  const first=new Date(month+'-01T00:00:00Z');
  const days=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const grid=el('div',null,'calendar-board');
  grid.setAttribute('aria-label',month+' 月曆');
  for(const [index,label] of (englishNav()?['Sun','Mon','Tue','Wed','Thu','Fri','Sat']:['日','一','二','三','四','五','六']).entries()){
   const weekday=el('span',label,'calendar-weekday');
   weekday.dataset.weekend=String(index===0||index===6);grid.append(weekday);
  }
  for(let i=0;i<first.getUTCDay();i++){
   const empty=el('div',null,'calendar-day');empty.setAttribute('aria-hidden','true');grid.append(empty);
  }
  for(let d=1;d<=days;d++){
   const key=month+'-'+String(d).padStart(2,'0'),dayRows=rows.filter(t=>t.date===key);
   const tile=button('',()=>calendarDayTickets(key,dayRows));
   tile.className='calendar-day';
   const weekday=(first.getUTCDay()+d-1)%7;
   tile.dataset.weekend=String(weekday===0||weekday===6);
   tile.dataset.filled=String(dayRows.length>0);
   tile.setAttribute('aria-label',key+'，'+dayRows.length+' 筆票根');
   const heading=el('span',null,'calendar-day-heading');
   heading.append(el('span',String(d),'calendar-day-number'));
   if(dayRows.length>1)heading.append(el('span',dayRows.length+' 筆','calendar-day-count'));
   tile.append(heading);
   const stack=el('div',null,'calendar-wallet');
   for(const t of dayRows.slice(0,3)){
    stack.append(calendarPreview(t,calendarPreviewObserver));
   }
   tile.append(stack);
   grid.append(tile);
  }
  view.replaceChildren(grid);
 }
 body.append(view);draw();
}
const imageCache=new Map();
function loadTicketImage(url){
 if(!imageCache.has(url))imageCache.set(url,new Promise(resolve=>{
  const img=new Image();img.crossOrigin='anonymous';img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=url;
 }));
 return imageCache.get(url);
}
async function ticketPNG(rows,title,columns,options={}){
 const width=590,height=225,gap=22,padding=32,header=title?72:0;
 const canvas=el('canvas');
 canvas.width=(padding*2+columns*width+(columns-1)*gap)*2;
 canvas.height=(padding*2+header+Math.ceil(rows.length/columns)*(height+gap)-gap)*2;
 const ctx=canvas.getContext('2d');ctx.scale(2,2);
 ctx.fillStyle='#211a2e';ctx.fillRect(0,0,canvas.width/2,canvas.height/2);
 if(title){ctx.fillStyle='#fff2ff';ctx.font='bold 35px system-ui';ctx.fillText(title,padding,64,canvas.width/2-2*padding)}
 for(const [i,t] of rows.entries()){
  const x=padding+(i%columns)*(width+gap),y=padding+header+Math.floor(i/columns)*(height+gap);
  const [_,paper,ink]=ticketStyles[t.template]||ticketStyles.classic;
  const native={台鐵:'#daece9',高鐵:'#fff3e2',捷運:'#e2eef8',飛機:'#e8f0e3'};
  ctx.fillStyle=t.template&&t.template!=='classic'?t.paper||paper:native[t.kind]||paper;
  ctx.beginPath();ctx.roundRect(x,y,width,height,12);ctx.fill();
  const img=t.cover?await loadTicketImage(t.cover):null;
  const ox=img?126:0;
  if(img){
   ctx.save();ctx.beginPath();ctx.roundRect(x,y,112,height,[12,0,0,12]);ctx.clip();
   const scale=Math.max(112/img.width,height/img.height);
   ctx.drawImage(img,x+(112-img.width*scale)/2,y+(height-img.height*scale)/2,img.width*scale,img.height*scale);ctx.restore();
  }
  if(options.native&&(!t.template||t.template==='classic')){
   ctx.save();ctx.beginPath();ctx.roundRect(x,y,width,height,12);ctx.clip();
   if(t.kind==='台鐵'){
    ctx.strokeStyle='#2d746424';ctx.lineWidth=2;
    for(let stripe=-height;stripe<width;stripe+=21){ctx.beginPath();ctx.moveTo(x+stripe,y+height);ctx.lineTo(x+stripe+height,y);ctx.stroke()}
   }
   if(t.kind==='高鐵'){ctx.fillStyle='#db651f';ctx.fillRect(x,y,width,50)}
   if(t.kind==='飛機'){ctx.fillStyle='#d1e3c9';ctx.fillRect(x+width-84,y,84,height)}
   ctx.restore();
  }
  ctx.fillStyle=options.native&&t.kind==='高鐵'&&(!t.template||t.template==='classic')?'#1e150d':t.template&&t.template!=='classic'?t.ink||ink:ink;
  ctx.font='bold 20px system-ui';ctx.fillText(options.native&&t.kind==='飛機'?'登機證 · BOARDING PASS':transportLabel(t),x+24+ox,y+37,width-48-ox);
  ctx.font='bold 31px system-ui';
  const maxTitleWidth=width-48-ox;
  const lines=[''];let clipped=false;
  for(const char of String(ticketTitle(t))){
   const i=lines.length-1;
   if(ctx.measureText(lines[i]+char).width<=maxTitleWidth)lines[i]+=char;
   else if(i===0)lines.push(char);
   else{clipped=true;break}
  }
  if(clipped){while(ctx.measureText(lines[1]+'…').width>maxTitleWidth&&lines[1])lines[1]=Array.from(lines[1]).slice(0,-1).join('');lines[1]+='…'}
  lines.forEach((line,i)=>ctx.fillText(line,x+24+ox,y+(lines.length===1?111:92+i*33)));
  ctx.font='19px system-ui';ctx.fillText([t.date,t.time,t.code,t.seat].filter(Boolean).join('  ·  '),x+24+ox,y+147,width-48-ox);
  ctx.strokeStyle=ctx.fillStyle;ctx.setLineDash([5,5]);ctx.beginPath();ctx.moveTo(x+24+ox,y+166);ctx.lineTo(x+width-24,y+166);ctx.stroke();ctx.setLineDash([]);
  ctx.fillText([t.caption,dollars(t)].filter(Boolean).join('  ·  '),x+24+ox,y+200,width-48-ox);
 }
 if(options.ratio){
  const [w,h]=options.ratio.split(':').map(Number);
  const unit=Math.ceil(Math.max(canvas.width/w,canvas.height/h));
  const output=el('canvas');output.width=w*unit;output.height=h*unit;
  const out=output.getContext('2d');out.fillStyle='#211a2e';out.fillRect(0,0,output.width,output.height);
  out.drawImage(canvas,(output.width-canvas.width)/2,(output.height-canvas.height)/2);
  return new Promise(resolve=>output.toBlob(resolve,'image/png'));
 }
 return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
}
async function poster(rows,title='票根海報'){
 const body=openAlbumDialog(title||'匯出票根');
 if(!rows.length){body.append(el('p','這裡還沒有票根。'));return}
 const status=el('p');status.setAttribute('role','status');
 if(rows.length>30)body.append(el('p','每張海報最多排 30 筆，依日期分頁。'));
 const pages=Array.from({length:Math.ceil(rows.length/30)},(_,i)=>rows.slice(i*30,i*30+30));
 const picture=el('img',null,'poster-preview');picture.hidden=true;picture.alt='票根圖片預覽';
 let idx=0,url='',blob=null,revision=0,ratio='',native=true,privateFields=false;
 const save=button('下載高清 PNG',()=>{
  if(!url)return;
  const link=el('a');link.href=url;const first=pages[idx][0],date=first.date.replaceAll('-',''),code=(first.code||'').replace(/[^a-z0-9]/gi,'');link.download=['ticket',date,code,pages.length>1?idx+1:''].filter(Boolean).join('-')+'.png';link.click();
 });
 save.dataset.exportPrimary='true';
 const share=button('分享圖片',async()=>{
  const file=new File([blob],(title||'票根')+'.png',{type:'image/png'});
  try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')status.textContent='無法開啟分享，請先下載圖片。'}
 });
 body.append(filter('票面',[['native','原票風格'],['simple','簡約分享卡']],'native',v=>{native=v==='native';update()}),
 filter('圖片比例',[['','自動'],['9:16','9:16 限時動態'],['4:5','4:5 貼文'],['16:9','16:9 橫式']],'',v=>{ratio=v;update()}));
 const privacy=el('label'),hide=el('input');hide.type='checkbox';hide.onchange=()=>{privateFields=hide.checked;update()};privacy.append(hide,' 隱藏座位、票價與封面照片');body.append(privacy);
 const update=async()=>{
  const rev=++revision;picture.hidden=true;blob=null;save.disabled=true;share.hidden=true;status.textContent='正在排版…';
  try{
   const page=privateFields?pages[idx].map(t=>({...t,seat:'',amount:'',cover:''})):pages[idx];
   const columns=ratio==='9:16'?1:Math.min(page.length,3);
   const next=await ticketPNG(page,title,columns,{native,ratio});
   if(rev!==revision)return;
   if(!next)throw Error('無法產生圖片。');
   blob=next;if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob);
   picture.src=url;picture.hidden=false;save.disabled=false;
   const file=new File([blob],'票根.png',{type:'image/png'});
   share.hidden=!navigator.canShare?.({files:[file]});
   status.textContent=pages.length>1?'第 '+(idx+1)+'／'+pages.length+' 頁':'';
  }catch(e){if(rev===revision)status.textContent=e.message}
 };
 const actions=el('div',null,'export-actions');actions.append(save,share);body.append(status,picture,actions);
 if(pages.length>1)body.append(filter('頁次',pages.map((_,i)=>[String(i),'第 '+(i+1)+' 頁']),'0',v=>{idx=Number(v);update()}));
 await update();
}
async function movieLookup(query){
 const url=new URL('https://itunes.apple.com/search');
 url.search=new URLSearchParams({term:query,entity:'movie',country:'TW',limit:'12'});
 const response=await fetch(url);
 if(!response.ok)throw Error('電影資料暫時無法取得。');
 return (await response.json()).results.filter(m=>m.trackName);
}
let ocrLibrary;
function loadOCR(){
 if(!ocrLibrary)ocrLibrary=new Promise((resolve,reject)=>{
  const script=el('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
  script.onload=()=>resolve(window.Tesseract);
  script.onerror=()=>{ocrLibrary=null;reject(Error('辨識工具下載失敗，請檢查網路後重試。'))};
  document.head.append(script);
 });
 return ocrLibrary;
}
async function scanTicket(file,progress){
 const engine=await loadOCR();
 const worker=await engine.createWorker('chi_tra+eng',1,{logger:m=>progress(m.status==='recognizing text'?'辨識 '+Math.round(m.progress*100)+'%':'準備辨識模型…')});
 try{return (await worker.recognize(file)).data.text}finally{await worker.terminate()}
}
function ticketDrafts(text){
 const clean=text.normalize('NFKC').replace(/[ \t]+/g,' ');
 const compact=clean.replace(/\s/g,'');
 const kind=/威秀|VIESHOW|秀泰|SHOWTIME|影城/i.test(compact)?'電影':/高鐵|THSR|T-EX/i.test(compact)?'高鐵':/捷運|MRT|metro/i.test(compact)?'捷運':/登機|BOARDING|FLIGHT/i.test(compact)?'飛機':/台鐵|臺鐵|臺灣鐵路|車次|自強|區間/i.test(compact)?'台鐵':/公車|客運/i.test(compact)?'公車':'其他';
 const dates=[...clean.matchAll(/(?:^|[^\d])((?:20\d{2}|1\d{2})\s*[年/.-]\s*\d{1,2}\s*[月/.-]\s*\d{1,2})/gm)];
 const blocks=dates.length>1?dates.map((m,i)=>clean.slice(m.index,i+1<dates.length?dates[i+1].index:undefined)):[clean];
 return blocks.map(block=>{
  const short=block.replace(/\s/g,'');
  const rawDate=short.match(/(?:20\d{2}|1\d{2})[年/.-]\d{1,2}[月/.-]\d{1,2}/)?.[0]||'';
  const time=block.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/)?.[0]?.padStart(5,'0')||'';
  const amount=short.match(/(?:NT\$|TWD|票價[:：]?|扣款[:：]?|金額[:：]?|\$)(\d+(?:,\d{3})*(?:\.\d+)?)/i)?.[1]?.replaceAll(',','')||'';
  const code=short.match(/(?:車次|班號|航班|FLIGHT)[:：]?([A-Z0-9]{2,8})/i)?.[1]||'';
 const route=block.match(/([\p{Script=Han}A-Z]{2,6})[ \t]*(?:→|➜| +至 +| +TO +)[ \t]*([\p{Script=Han}A-Z]{2,6})/u);
  const from=route?.[1]||'',to=route?.[2]||'';
  const seat=short.match(/(?:座位|座號|SEAT)[:：]?([A-Z]{0,2}\d{1,3}[A-Z]?)/i)?.[1]||short.match(/([A-Z]|\d{1,2})排(\d{1,3})(?:號|座)/i)?.slice(1).join('-')||'';
  const field=pattern=>block.match(pattern)?.[1]?.trim()||'';
  const title=kind==='電影'?field(/(?:片名|電影名稱)\s*[:：]\s*([^\n\r]+)/i):'';
  const venue=kind==='電影'?field(/(?:影城|場地)\s*[:：]\s*([^\n\r]+)/i):'';
  return {kind,date:importDate(rawDate,false),time,amount,code,from,to,seat,title,venue};
 });
}
