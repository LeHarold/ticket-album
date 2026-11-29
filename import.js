function zipEntries(bytes) {
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let end=bytes.length-22;
 for(;end>=Math.max(0,bytes.length-65557);end--)if(view.getUint32(end,true)===0x06054b50)break;
 if(end<Math.max(0,bytes.length-65557))throw Error('無法讀取這份 Excel 活頁簿。');
 const entries=new Map(),decoder=new TextDecoder();
 let pos=view.getUint32(end+16,true);
 for(let i=0;i<view.getUint16(end+10,true);i++){
  if(view.getUint32(pos,true)!==0x02014b50)throw Error('Excel 檔案格式不完整。');
  const size=view.getUint16(pos+28,true),name=decoder.decode(bytes.subarray(pos+46,pos+46+size));
  entries.set(name,{offset:view.getUint32(pos+42,true),length:view.getUint32(pos+20,true),expanded:view.getUint32(pos+24,true),method:view.getUint16(pos+10,true)});
  pos+=46+size+view.getUint16(pos+30,true)+view.getUint16(pos+32,true);
 }
 return async name=>{
  const entry=entries.get(name);if(!entry)return '';
  if(entry.expanded>25_000_000)throw Error('這個工作表太大，請拆成較小的檔案。');
  const start=entry.offset+30+view.getUint16(entry.offset+26,true)+view.getUint16(entry.offset+28,true);
  const compressed=bytes.subarray(start,start+entry.length);
  if(entry.method===0)return decoder.decode(compressed);
  if(entry.method!==8)throw Error('無法解壓縮這份活頁簿。');
  const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
 };
}
const nodes=(root,name)=>Array.from(root.getElementsByTagNameNS('*',name));
async function excelTables(file){
 const get=zipEntries(new Uint8Array(await file.arrayBuffer()));
 const xml=async path=>new DOMParser().parseFromString(await get(path),'application/xml');
 const [book,rels,strings]=await Promise.all([xml('xl/workbook.xml'),xml('xl/_rels/workbook.xml.rels'),xml('xl/sharedStrings.xml')]);
 const targets=new Map(nodes(rels,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
 const shared=nodes(strings,'si').map(x=>nodes(x,'t').map(n=>n.textContent).join(''));
 const result=[];
 for(const sheet of nodes(book,'sheet')){
  const target=targets.get(sheet.getAttribute('r:id'));
  if(!target)continue;
  const path=target.startsWith('/')?target.slice(1):'xl/'+target;
  const page=await xml(path);
  result.push({name:sheet.getAttribute('name'),date1904:/^(true|1)$/.test(nodes(book,'workbookPr')[0]?.getAttribute('date1904')),rows:nodes(page,'row').map(row=>{
   const values=[];
   for(const cell of nodes(row,'c')){
    const ref=(cell.getAttribute('r')||'').match(/^[A-Z]+/);
    if(!ref)continue;
    const col=[...ref[0]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
    const raw=nodes(cell,'v')[0]?.textContent||'';
    const type=cell.getAttribute('t');
    values[col]=type==='s'?shared[Number(raw)]||'':type==='inlineStr'?nodes(cell,'t').map(t=>t.textContent).join(''):raw;
   }
   return values;
  })});
 }
 return result;
}
function parseDelimited(text,separator){
 const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){
   if(quoted&&text[i+1]==='"'){field+='"';i++}else quoted=!quoted;
  }else if(!quoted&&c===separator){row.push(field);field=''}
  else if(!quoted&&(c==='\n'||c==='\r')){
   row.push(field);rows.push(row);row=[];field='';
   if(c==='\r'&&text[i+1]==='\n')i++;
  }else field+=c;
 }
 if(field||row.length)rows.push([...row,field]);
 return rows;
}
const aliases={date:['乘車日期','搭乘日期','日期','出發日期','交易日期','date'],from:['出發站','起站','起點','出發地','from'],to:['抵達站','到達站','終點','迄站','抵達地','to'],kind:['交通工具','交通方式','kind'],code:['車次','班次','航班','班號','train'],amount:['金額','票價','實付金額','扣款金額','amount'],currency:['幣別','currency'],quantity:['票數','張數','quantity'],time:['發車時間','出發時間','時間','time'],status:['訂單狀態','status'],payment:['付款狀態','payment'],originCountry:['出發國家','originCountry'],destinationCountry:['抵達國家','destinationCountry'],origin:['出發地區','origin'],destination:['抵達地區','destination'],trip:['旅程名稱','trip']};
function importDate(value,date1904){
 if(/^\d{4,6}(\.\d+)?$/.test(value)&&Number(value)>20000&&Number(value)<100000)return new Date((Number(value)-(date1904?24107:25569))*86400000).toISOString().slice(0,10);
 const m=value.match(/^(\d{2,4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日|[ T]|$)/);
 if(!m)return '';
 const year=+m[1]+(m[1].length<4?1911:0),month=+m[2],day=+m[3];
 const date=new Date(Date.UTC(year,month-1,day));
 return date.getUTCMonth()===month-1&&date.getUTCDate()===day?date.toISOString().slice(0,10):'';
}
function importedTickets(table,defaultKind){
 const normalized=x=>String(x??'').replace(/[\s\uFEFF]/g,'').toLowerCase();
 const has=(row,field)=>row.some(v=>aliases[field].some(a=>normalized(a)===normalized(v)));
 const header=table.rows.findIndex(row=>has(row,'date')&&(has(row,'from')||has(row,'to')||has(row,'amount')));
 if(header<0)return null;
 const indexes=Object.fromEntries(Object.entries(aliases).map(([k,names])=>[k,table.rows[header].findIndex(v=>names.some(a=>normalized(a)===normalized(v)))]));
 const reasons={unpaid:0,invalid:0,excluded:0};
 const records=[],skipped=[];
 const transactionColumn=table.rows[header].findIndex(value=>/^(訂單編號|交易編號|票券編號|transactionid|orderid)$/i.test(String(value).trim()));
 for(const [index,row] of table.rows.slice(header+1).entries()){
  if(!row.some(v=>String(v??'').trim()))continue;
  const t=Object.fromEntries(Object.entries(indexes).map(([k,i])=>[k,String(row[i]??'').trim()]));
  t.date=importDate(t.date,table.date1904);
  t.quantity=t.quantity===''?1:Number(t.quantity);
  const paid= /^(已付款|付款成功|已支付|支付成功|paid)$/i.test(t.payment);
  const eligible=indexes.payment>=0?paid:!(/取消|逾期|未付款|已退款|已退換票/.test(t.status)||t.quantity<=0);
  if(!eligible){reasons[indexes.payment>=0?'unpaid':'excluded']++;skipped.push([header+index+2,indexes.payment>=0?'未確認付款':'訂單狀態或票數不符']);continue}
  if(!t.date||(!t.from&&!t.to&&!t.amount)){reasons.invalid++;skipped.push([header+index+2,!t.date?'缺少有效日期':'缺少站名或金額']);continue}
  if(transactionColumn>=0)t.transactionId=String(row[transactionColumn]??'').trim();
  t.kind=t.kind.replace('臺鐵','台鐵').replace('航空','飛機')||defaultKind;
  if(!['台鐵','高鐵','捷運','飛機','公車','電影','演出','景點','其他'].includes(t.kind)){t.transportName=t.kind;t.kind='其他'}
  if(['台鐵','高鐵'].includes(t.kind)){
   if([t.originCountry,t.destinationCountry].some(country=>country&&!['臺灣','台灣','Taiwan','TW'].includes(country))){reasons.invalid++;skipped.push([header+index+2,'台鐵／高鐵票出現非臺灣國家欄位']);continue}
   t.originCountry='臺灣';t.destinationCountry='臺灣';
  }
  if(t.amount){const amount=t.amount.replace(/[,\s$]/g,'');t.amount=Number.isFinite(Number(amount))?String(Number(amount)):''}
  if(/^0\.\d+$/.test(t.time)){const minutes=Math.round(Number(t.time)*1440)%1440;t.time=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0')}
  records.push(t);
 }
 return {records,reasons,skipped};
}
function ticketKey(ticket){
 const text=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').replaceAll('台','臺');
 const number=value=>text(value)&&Number.isFinite(Number(value))?String(Number(value)):text(value);
 return JSON.stringify([ticket.kind,ticket.kind==='其他'?text(ticket.transportName):'',ticket.date,text(ticket.from),text(ticket.to),text(ticket.code).replace(/\s*次$/,''),text(ticket.time),number(ticket.amount),(text(ticket.currency)||'TWD').toUpperCase(),number(ticket.quantity??1)]);
}
if(typeof module!=='undefined')module.exports={zipEntries,parseDelimited,importedTickets,ticketKey};
