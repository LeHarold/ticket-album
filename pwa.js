let installPrompt;
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault();installPrompt=event;
});
window.addEventListener('appinstalled',()=>{installPrompt=null});

function appSettings(body){
 const section=document.createElement('section');
 const label=document.createElement('p');
 const install=document.createElement('button');
 install.type='button';install.textContent='安裝旅途票簿';
 const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
 const available=location.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 label.textContent=standalone?'目前以 App 模式開啟。':available?'第一次開啟時會準備離線使用。':'目前是本機檔案。請用 HTTPS 或 localhost 開啟以安裝。';
 if(available&&navigator.serviceWorker&&!standalone){
  if(navigator.serviceWorker.controller)label.textContent='此裝置可離線開啟收藏簿與月曆。';
  else navigator.serviceWorker.ready.then(()=>{label.textContent='此裝置可離線開啟收藏簿與月曆。'});
 }
 install.hidden=!available||standalone;
 install.onclick=async()=>{
  if(installPrompt){
   const prompt=installPrompt;installPrompt=null;
   try{await prompt.prompt();if((await prompt.userChoice).outcome==='accepted')label.textContent='已接受安裝。'}
   catch{label.textContent='請使用瀏覽器選單中的安裝應用程式。'}
  }else{
   label.textContent='請從瀏覽器選單選「安裝應用程式」。在 iPhone 的 Safari，使用「分享 → 加入主畫面」。';
  }
 };
 section.append(install,label);body.append(section);
}

if('serviceWorker' in navigator&&window.isSecureContext&&['http:','https:'].includes(location.protocol)){
 navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(error=>console.warn('離線啟用失敗',error));
}
