const syncSettingsKeys=['album-preview-placement','album-columns','album-sort','album-background','album-custom-backgrounds','album-custom-transports'];
const emptyAlbum=()=>({tickets:[],settings:{}});
function orderedJson(value){
 return JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)
  ?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
}
function sameValue(a,b){return orderedJson(a)===orderedJson(b)}
function mergeAlbums(base,local,remote){
 const maps=[base,local,remote].map(a=>new Map(a.tickets.map(t=>[t.id,t])));
 const [before,mine,theirs]=maps;
 const ids=new Set([...before.keys(),...mine.keys(),...theirs.keys()]);
 const tickets=[];let conflicts=0;
 for(const id of ids){
  const b=before.get(id),l=mine.get(id),r=theirs.get(id);
  const removed=[b,l,r].find(t=>t?.purgedAt);
  if(removed){tickets.push({id,deletedAt:removed.deletedAt,purgedAt:removed.purgedAt});continue}
  if(sameValue(l,r)||sameValue(r,b)){if(l)tickets.push(l);continue}
  if(sameValue(l,b)){if(r)tickets.push(r);continue}
  if(!l||!r){tickets.push(l||r);conflicts++;continue}
  const merged={};let conflict=false;
  for(const key of new Set([...Object.keys(b||{}),...Object.keys(l),...Object.keys(r)])){
   if(sameValue(l[key],r[key])||sameValue(r[key],b?.[key]))merged[key]=l[key];
   else if(sameValue(l[key],b?.[key]))merged[key]=r[key];
   else{merged[key]=l[key];conflict=true}
  }
  tickets.push(merged);
  if(conflict){
   const occupied=new Set([...ids,...tickets.map(t=>t.id)]);
   let copy=Date.now()*1000+tickets.length;
   while(occupied.has(copy))copy++;
   tickets.push({...r,id:copy,note:[r.note,'另一台裝置的版本'].filter(Boolean).join('\n')});
   conflicts++;
  }
 }
 const settings={};
 for(const key of syncSettingsKeys){
  const b=base.settings[key],l=local.settings[key],r=remote.settings[key];
  if(key==='album-custom-backgrounds'||key==='album-custom-transports'){settings[key]=[...new Set([...(l||[]),...(r||[])])];continue}
  const value=sameValue(l,b)?r:l;
  if(value!==undefined)settings[key]=value;
 }
 return {album:{tickets,settings},conflicts};
}
function deviceAlbum(){
 const settings={};
 for(const key of syncSettingsKeys){const value=localStorage.getItem(key);if(value!==null)settings[key]=JSON.parse(value)}
 return {tickets:read('album-preview-tickets',[]).filter(t=>t.id>5),settings};
}
function applySyncedAlbum(snapshot){
 tickets=[...tickets.filter(t=>t.id<=5),...snapshot.tickets];
 localStorage.setItem('album-preview-tickets',JSON.stringify(tickets));
 for(const [key,value] of Object.entries(snapshot.settings))localStorage.setItem(key,JSON.stringify(value));
 placement=read('album-preview-placement','destination');columns=read('album-columns','auto');
 sort=read('album-sort','newest');background=read('album-background','');savedColors=read('album-custom-backgrounds',[]);
 applyBackground();render();
}
const driveScope='https://www.googleapis.com/auth/drive.appdata';
const driveName='ticket-album.json';
let driveSession=null, driveWork=null, driveTimer, driveMessage='票簿儲存在此裝置。';
async function driveRequest(session,path,options={}){
 const response=await fetch('https://www.googleapis.com'+path,{...options,headers:{...options.headers,Authorization:'Bearer '+session.token}});
 if(response.status===401){if(driveSession===session)driveSession=null;throw Error('Google 授權已到期，請重新連線。')}
 if(!response.ok){
  const data=await response.json().catch(()=>null);
  const reason=data?.error?.errors?.[0]?.reason||data?.error?.status||'';
  const messages={accessNotConfigured:'Google Drive API 尚未啟用。',SERVICE_DISABLED:'Google Drive API 尚未啟用。',insufficientPermissions:'Google Drive 權限不足，請重新授權。',storageQuotaExceeded:'Google Drive 空間不足。',rateLimitExceeded:'同步請求過於頻繁，請稍後再試。'};
  const operation=options.method?'寫入':path.includes('alt=media')?'讀取':'查找';
  throw Error(messages[reason]||('Google Drive '+operation+'失敗（HTTP '+response.status+(reason?'／'+reason:'')+'）。'));
 }
 return response.json();
}
function driveStatus(message){
 driveMessage=message;
 const label=document.getElementById('drive-status');if(label)label.textContent=message;
 const badge=document.getElementById('syncIndicator');if(badge){badge.textContent=driveSession?'Google Drive':'On device';badge.title=message}
}
function syncAlbum(){
 if(!driveSession)return Promise.resolve();
 if(Date.now()>=driveSession.expires){driveSession=null;driveStatus('Google 授權已到期，請重新登入。');return Promise.resolve()}
 if(driveWork)return driveWork;
 const session=driveSession;
 driveWork=(async()=>{
  driveStatus('正在同步至個人 Google Drive…');
  const params=new URLSearchParams({spaces:'appDataFolder',q:"name = '"+driveName+"'",fields:'files(id,createdTime),nextPageToken',pageSize:'100'});
  const files=[];
  do{
   const page=await driveRequest(session,'/drive/v3/files?'+params);
   files.push(...(page.files||[]));
   if(!page.nextPageToken)break;
   params.set('pageToken',page.nextPageToken);
  }while(true);
  files.sort((a,b)=>(a.createdTime||'').localeCompare(b.createdTime||'')||a.id.localeCompare(b.id));
  const id=files[0]?.id;
  const remote=id?await driveRequest(session,'/drive/v3/files/'+encodeURIComponent(id)+'?alt=media'):emptyAlbum();
  const valid=a=>Array.isArray(a?.tickets)&&a.settings&&typeof a.settings==='object'&&!Array.isArray(a.settings);
  if(!valid(remote))throw Error('雲端票簿格式無法讀取。');
  let recovered=remote;
  for(const file of files.slice(1)){
   const copy=await driveRequest(session,'/drive/v3/files/'+encodeURIComponent(file.id)+'?alt=media');
   if(!valid(copy))throw Error('其中一份雲端票簿格式無法讀取，原始資料已保留。');
   recovered=mergeAlbums(emptyAlbum(),recovered,copy).album;
  }
  if(driveSession!==session)return;
  const local=deviceAlbum(),baseline=session.baseline||emptyAlbum(),{album}=mergeAlbums(baseline,local,recovered);
  if(!sameValue(album,remote)||!id){
   const boundary='ticket-album-'+crypto.randomUUID();
   const metadata={name:driveName,mimeType:'application/json',...(!id?{parents:['appDataFolder']}:{})};
   const payload=['--'+boundary,'Content-Type: application/json; charset=UTF-8','',JSON.stringify(metadata),'--'+boundary,'Content-Type: application/json; charset=UTF-8','',JSON.stringify(album),'--'+boundary+'--',''].join('\r\n');
   await driveRequest(session,'/upload/drive/v3/files'+(id?'/'+encodeURIComponent(id):'')+'?uploadType=multipart',{method:id?'PATCH':'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:payload});
  }
  if(driveSession!==session)return;
  const latest=deviceAlbum();
  applySyncedAlbum(mergeAlbums(local,latest,album).album);
  session.baseline=album;
  for(const file of files.slice(1)){
   await driveRequest(session,'/drive/v3/files/'+encodeURIComponent(file.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:driveName+'.recovered-'+file.id})});
  }
  driveStatus('已同步至 Google Drive · '+new Date().toLocaleTimeString('zh-TW'));
  if(!sameValue(local,latest))queueDriveSync();
 })().catch(error=>driveStatus(error.message+' 本機票根仍可使用。')).finally(()=>{driveWork=null});
 return driveWork;
}
function queueDriveSync(){
 if(!driveSession)return;
 clearTimeout(driveTimer);driveTimer=setTimeout(()=>syncAlbum(),1100);
}
function cloudSettings(body){
 const heading=el('h3','Google 帳號與同步'),status=el('p',driveMessage);status.id='drive-status';status.setAttribute('role','status');
 const connect=button('使用 Google 登入並同步',()=>{
  const id=window.TICKET_ALBUM_GOOGLE_CLIENT_ID;
  if(!id){driveStatus('管理者尚未設定 Google OAuth Client ID。');return}
  if(!window.google?.accounts?.oauth2){driveStatus('Google 登入元件尚未載入，請確認網路後重試。');return}
  if(driveWork){driveStatus('正在同步，請稍候。');return}
  if(driveSession&&Date.now()<driveSession.expires){syncAlbum();return}
  google.accounts.oauth2.initTokenClient({client_id:id,scope:driveScope,callback:response=>{
   if(response.error||!response.access_token||!google.accounts.oauth2.hasGrantedAllScopes(response,driveScope)){driveStatus('未取得 Google Drive 同步授權。');return}
   driveSession={token:response.access_token,expires:Date.now()+Math.max(1,(Number(response.expires_in)||3600)-30)*1000,baseline:null};syncAlbum();
  },error_callback:()=>driveStatus('Google 登入視窗已關閉或遭到阻擋。')}).requestAccessToken({prompt:'select_account'});
 });
 body.append(heading,el('p','連線後會合併此裝置的票根與你選取的 Google Drive 票簿。共用裝置請先確認票根歸屬。'),connect,button('立即同步',()=>driveSession?syncAlbum():driveStatus('請先使用 Google 登入。')),button('中斷 Google 同步',()=>{
  if(driveWork){driveStatus('請等這次同步完成後再中斷。');return}
  driveSession=null;clearTimeout(driveTimer);driveStatus('已中斷 Google 同步。此裝置仍保有票根。');
 }),status);
}
window.addEventListener('album-local-change',queueDriveSync);
window.addEventListener('online',queueDriveSync);
