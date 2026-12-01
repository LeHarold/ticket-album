// Live place search using Photon / OpenStreetMap. No bundled station directory.
const placeResults=new Map();
let placeQueue=Promise.resolve(),lastPlaceQuery=0;
const normalizePlaceName=value=>String(value||'').normalize('NFKC').replaceAll('台','臺').trim().toLowerCase().replace(/^(?:臺鐵|高鐵|臺灣高鐵)\s*/,'').replace(/(?:火車站|車站|捷運站|\s+station|站)$/i,'').replace(/\s+/g,'');
function placeQueryName(value){
 return String(value||'').normalize('NFKC').trim().replace(/^(?:台鐵|臺鐵|高鐵|台灣高鐵|臺灣高鐵)\s*/,'').replace(/(?:火車站|車站|捷運站|\s+station|站)$/i,'').trim();
}
function placeFromFeature(feature){
 const p=feature.properties||{},code=String(p.countrycode||'').toUpperCase();
 let country=p.country||'';
 if(code){try{country=new Intl.DisplayNames(['zh-Hant'],{type:'region'}).of(code)||country}catch{}}
 country=country.replaceAll('台灣','臺灣');
 const region=code==='TW'?(p.county||(!/台灣省|臺灣省|Taiwan Province/i.test(p.state||'')?p.state:'')||p.city||''):(p.state||p.county||p.city||'');
 if(!country||!region)return null;
 return {
  name:p.name||p.city||region,country,
  region:code==='TW'?region.replaceAll('台','臺').replace(/[縣市]$/,''):region,
  countryCode:code,category:p.osm_key||'',type:p.osm_value||'',
  latitude:feature.geometry?.coordinates?.[1],longitude:feature.geometry?.coordinates?.[0],
  description:[p.name,p.city,p.county,p.state,country].filter((s,i,a)=>s&&a.indexOf(s)===i).join(' · ')
 };
}
function placeCandidates(features,kind){
 const domestic=['台鐵','高鐵'].includes(kind);
 const parsed=features.map(placeFromFeature).filter(p=>p&&(!domestic||p.countryCode==='TW'));
 const matches=p=>kind==='飛機'?p.category==='aeroway'&&['aerodrome','terminal'].includes(p.type)
  :['台鐵','高鐵','捷運'].includes(kind)?p.category==='railway'&&['station','halt','tram_stop'].includes(p.type)
  :kind==='公車'?p.category==='highway'&&p.type==='bus_stop'||p.category==='amenity'&&p.type==='bus_station':true;
 const transport=parsed.filter(matches);
 const values=['台鐵','高鐵','捷運','飛機'].includes(kind)?transport:transport.length?transport:parsed;
 const keys=new Set();
 return values.filter(p=>{
  const key=[normalizePlaceName(p.name),p.country,p.region].join('|');
  if(keys.has(key))return false;keys.add(key);return true;
 });
}
async function searchStationPlace(value,kind,options={}){
 if(['台鐵','高鐵'].includes(kind))options={...options,countryCode:'TW'};
 const query=placeQueryName(value);
 if(query.length<2)return [];
 const cacheKey=kind+'|'+query.toLowerCase()+'|'+(options.countryCode||'');
 if(placeResults.has(cacheKey))return placeResults.get(cacheKey);
 const task=placeQueue.catch(()=>{}).then(async()=>{
  if(placeResults.has(cacheKey))return placeResults.get(cacheKey);
  const wait=Math.max(0,lastPlaceQuery+1200-Date.now());
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  lastPlaceQuery=Date.now();
  const url=new URL('https://photon.komoot.io/api/');
  url.search=new URLSearchParams({q:query,limit:'8'});
  if(options.countryCode)url.searchParams.set('countrycode',options.countryCode);
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'strict-origin-when-cross-origin'});
   if(!response.ok)throw Error('線上查詢暫時無法使用，請稍後重試或手動填寫國家與地區。');
   const data=await response.json();
   const results=placeCandidates(Array.isArray(data.features)?data.features:[],kind);
   placeResults.set(cacheKey,results);return results;
  }catch(error){
   if(error.name==='AbortError')throw Error('線上查詢逾時，請重試或手動填寫國家與地區。');
   throw error;
  }finally{clearTimeout(timeout)}
 });
 placeQueue=task.then(()=>{});
 return task;
}
function attachStationLookup({inputs,labels,form,refresh,locationState}){
 const fieldMap={from:['originCountry','origin'],to:['destinationCountry','destination']};
 for(const [side,[countryKey,regionKey]] of Object.entries(fieldMap)){
  const input=inputs[side],info=el('div',null,'place-lookup'),message=el('p'),choices=el('div',null,'place-choices');
  message.setAttribute('role','status');
  const current={version:0,auto:null,manual:false};
  const meta=locationState[side];
  if(meta&&meta.query===input.value&&meta.country===inputs[countryKey].value&&meta.region===inputs[regionKey].value)current.auto=meta;
  else current.manual=Boolean(inputs[regionKey].value||inputs[countryKey].value&&!['台鐵','高鐵'].includes(inputs.kind.value));
  function clearAuto(){
   if(current.auto&&!current.manual){
    if(inputs[countryKey].value===current.auto.country)inputs[countryKey].value='';
    if(inputs[regionKey].value===current.auto.region)inputs[regionKey].value='';
   }
   if(['台鐵','高鐵'].includes(inputs.kind.value))inputs[countryKey].value='臺灣';
   current.auto=null;delete locationState[side];
  }
  function apply(place,query,force){
   if(input.value.trim()!==query)return;
   const preserve=current.manual&&!force;
   if(!preserve){
    inputs[countryKey].value=place.country;inputs[regionKey].value=place.region;
    current.manual=false;
    current.auto={query:input.value,country:place.country,region:place.region,countryCode:place.countryCode};
    locationState[side]=current.auto;
   }
   choices.replaceChildren();
   if(preserve){
    message.textContent='查到 '+place.country+'／'+place.region+'，目前保留你的手動設定。';
    choices.append(button('改用此地區',()=>apply(place,query,true)));
   }else message.textContent='已帶入 '+place.country+'／'+place.region;
   refresh();
  }
  async function lookup(force=false){
   const query=input.value.trim(),kind=inputs.kind.value,version=++current.version;
   if(!query||input.disabled){message.textContent='';choices.replaceChildren();return}
   if(query.length<2){message.textContent='請輸入完整站名，再查詢所在地。';return}
   message.textContent='正在查詢所在地…';choices.replaceChildren();
   try{
    await placeQueue.catch(()=>{});
    if(version!==current.version||!form.isConnected)return;
    const other=locationState[side==='from'?'to':'from'];
    const localTransit=['台鐵','高鐵','捷運','公車'].includes(kind);
    const countryCode=['台鐵','高鐵'].includes(kind)?'TW':localTransit?other?.countryCode:'';
    let results=await searchStationPlace(query,kind,countryCode?{countryCode}:{});
    if(!results.length&&countryCode&&!['台鐵','高鐵'].includes(kind))results=await searchStationPlace(query,kind);
    if(version!==current.version||input.value.trim()!==query||inputs.kind.value!==kind||!form.isConnected)return;
    if(!results.length){message.textContent='找不到所在地。請加上城市或國家名稱重試，也可以直接手動填寫。';return}
    const exact=results.filter(p=>normalizePlaceName(p.name)===normalizePlaceName(query));
    const uniqueLocations=new Set(exact.map(p=>p.country+'|'+p.region));
    const knownTransport=p=>p.category==='railway'||p.category==='aeroway'||p.category==='highway';
    if(uniqueLocations.size===1&&exact.some(knownTransport)){apply(exact.find(knownTransport),query,force);return}
    message.textContent='請選擇正確的站點，帶入國家與地區。';
    for(const place of results)choices.append(button(place.description,()=>apply(place,query,force)));
   }catch(error){
    if(version===current.version&&form.isConnected)message.textContent=error.message==='Failed to fetch'?'目前無法連線查詢，請重試或手動填寫國家與地區。':error.message;
   }
  }
  input.addEventListener('input',()=>{
   current.version++;clearAuto();message.textContent='輸入完成並離開欄位後，會線上查詢所在地。';choices.replaceChildren();refresh();
  });
  input.addEventListener('blur',()=>lookup());
  for(const key of [countryKey,regionKey])inputs[key].addEventListener('input',()=>{current.manual=true;current.auto=null;delete locationState[side]});
  info.hidden=input.disabled;
  info.append(message,choices);
  labels[side].after(info);
  inputs.kind.addEventListener('change',()=>{
   current.version++;clearAuto();choices.replaceChildren();message.textContent='';info.hidden=input.disabled;
   current.manual=Boolean(inputs[regionKey].value);refresh();
   if(input.value&&!input.disabled)lookup();
  });
  if(input.value&&!input.disabled&&(!inputs[countryKey].value||!inputs[regionKey].value))lookup();
 }
 const attribution=el('p',null,'place-attribution'),link=el('a','Photon · © OpenStreetMap contributors');
 link.href='https://www.openstreetmap.org/copyright';link.target='_blank';link.rel='noopener noreferrer';
 attribution.append('線上查詢只傳送站名。',link);form.append(attribution);
}
if(typeof module!=='undefined')module.exports={normalizePlaceName,placeQueryName,placeFromFeature,placeCandidates};
