import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';

const html=await fs.readFile(new URL('../index.html',import.meta.url),'utf8');
function section(start,end){
 const a=html.indexOf(start),b=html.indexOf(end,a+start.length);
 if(a<0||b<0)throw Error('cannot locate '+start);
 return html.slice(a,b);
}
const ctx=vm.createContext({});
vm.runInContext(section('const VENUES=', 'const BRANCHES=')+
 section('function validDate101(', 'function runOrder101(')+
 section('function kArchiveUrl112(', 'let dailyRead112=')+
 section('function crcK114(', 'function renderDailyAudit115(')+
 section('function decodePublishedDaily171(', 'async function autoPublishedDaily171('),ctx);
const [dest,...flags]=process.argv.slice(2);
if(!dest)throw Error('usage: node scripts/build-k-index.mjs DEST [--dates FILE] [--fixtures DIR] [--seed FILE] [--preserve-public]');
const out=resolve(dest);
await fs.mkdir(out,{recursive:true});
const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const flag=x=>flags.includes(x)?flags[flags.indexOf(x)+1]:null;
const selected=flag('--dates');
const dates=selected?(await fs.readFile(selected,'utf8')).trim().split(/\s+/):
 Array.from({length:90},(_,i)=>new Date(Date.parse(today+'T00:00:00Z')-(i+1)*86400000).toISOString().slice(0,10));
if(dates.length>90||!dates.every(d=>ctx.validDate101(d)&&d<today)||new Set(dates).size!==dates.length)
 throw Error('invalid dates');
const fixtures=flag('--fixtures');
const ready=new Set(), failures=new Map(), retries=[];
const dateSet=new Set(dates), retryLater=new Set();
const publicBase='https://tomo2013-beep.github.io/boat-racer-audit/data/k/';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let sourcePaused=false;
async function jsonFromPublic(name,maxBytes){
 const response=await fetch(publicBase+name,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('Published data HTTP '+response.status);
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBounded(response,maxBytes)));
}
async function readBounded(response,maxBytes){
 if(Number(response.headers.get('content-length'))>maxBytes)throw Error('response size');
 if(!response.body)throw Error('empty response');
 const reader=response.body.getReader(),chunks=[];
 let size=0;
 while(true){
  const {value,done}=await reader.read();if(done)break;
  size+=value.length;
  if(size>maxBytes){await reader.cancel();throw Error('response size');}
  chunks.push(value);
 }
 return Buffer.concat(chunks);
}
async function saveValidated(doc,day){
 ctx.decodePublishedDaily171(doc,day);
 const final=out+'/'+day+'.json';
 await fs.writeFile(final+'.tmp',JSON.stringify(doc)+'\n');
 await fs.rename(final+'.tmp',final);
 ready.add(day);
}
async function cached(day){
 try{ctx.decodePublishedDaily171(JSON.parse(await fs.readFile(out+'/'+day+'.json','utf8')),day);ready.add(day);return true;}
 catch{return false;}
}
// Prefer the last verified cache and fill holes from the one-time audited seed.
for(const day of dates)await cached(day);
const seedPath=flag('--seed');
if(seedPath){
 const encoded=(await fs.readFile(seedPath,'utf8')).replace(/\s/g,'');
 if(encoded.length>250000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('invalid seed encoding');
 const bundled=JSON.parse(gunzipSync(Buffer.from(encoded,'base64'),{maxOutputLength:1800000}).toString('utf8'));
 if(bundled.schema!=='boat-official-k-seed/1.0'||!Array.isArray(bundled.entries)||bundled.entries.length>30)
  throw Error('invalid recovery seed');
 const seen=new Set();
 for (const doc of bundled.entries){
  if(!ctx.validDate101(doc?.date)||seen.has(doc.date))throw Error('duplicate or invalid seed date');
  seen.add(doc.date);
  ctx.decodePublishedDaily171(doc,doc.date);
  if(dateSet.has(doc.date)&&!ready.has(doc.date))await saveValidated(doc,doc.date);
 }
}
// When old cache is incomplete, restore days already released (don't regress
// public coverage merely because the official server is briefly unavailable).
if(flags.includes('--preserve-public')){
 const manifest=await jsonFromPublic('manifest.json',24000);
 if(manifest.schema!=='boat-official-k-catalog/1.0'||!Array.isArray(manifest.dates)||manifest.dates.length>100||
    !manifest.dates.every(ctx.validDate101)||new Set(manifest.dates).size!==manifest.dates.length)
  throw Error('previous public manifest could not be validated; no deployment');
 for(const day of manifest.dates.filter(d=>dateSet.has(d)&&!ready.has(d))){
  const doc=await jsonFromPublic(day+'.json',220000);
  await saveValidated(doc,day);
 }
}
const retained=ready.size;
const pending=dates.filter(d=>!ready.has(d));
function upstreamFailure(message,kind){
 const e=new Error(message);e.upstreamKind=kind;return e;
}
async function fromOfficial(url,second){
 let response;
 try{response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(second?18000:9000)});}
 catch(e){if(e?.name==='TimeoutError'||e?.name==='AbortError'||e instanceof TypeError)
   throw upstreamFailure(e.message,'retry');throw e;}
 if(response.status===429){
  sourcePaused=true;
  throw upstreamFailure('HTTP 429: remaining requests postponed to the next run','pause');
 }
 if(!response.ok)throw upstreamFailure('HTTP '+response.status,[408,500,502,503,504].includes(response.status)?'retry':'permanent');
 try{return await readBounded(response,512000);}catch(e){
  if(e?.name==='TimeoutError'||e?.name==='AbortError'||e instanceof TypeError)
   throw upstreamFailure(e.message,'retry');
  throw e;
 }
}
let cursor=0;
async function one(day,second=false){
 const url=ctx.kArchiveUrl112(day);
 if(ready.has(day))return;
 const name='K'+day.replaceAll('-','').slice(2)+'.LZH';
 const raw=fixtures?await fs.readFile(resolve(fixtures,name)):await fromOfficial(url,second);
 const buffer=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
 const plain=ctx.extractK114(buffer,name).plain;
 const data=ctx.parseDaily112(new TextDecoder('shift_jis',{fatal:true}).decode(plain));
 if(data.day!==day)throw Error('archive day mismatch');
 const json={schema:'boat-official-k-index/1.0',date:day,archive_url:url,archive_sha256:createHash('sha256').update(raw).digest('hex'),
  races:[...data.races].map(([key,rows])=>{
   const [venue,no]=key.split('/');
   return [venue,Number(no),[...rows.values()].map(r=>[r.registration_number,r.boat_number,r.finish,r.actual_entry_course,r.st])];
  })};
 ctx.decodePublishedDaily171(json,day);
 await saveValidated(json,day);
 failures.delete(day);
}
async function worker(){
 while(!sourcePaused&&cursor<pending.length){
  const day=pending[cursor++];
  try{await one(day);}catch(e){
   failures.set(day,e.message);
   if(e.upstreamKind==='retry')retries.push(day);
  }
 }
}
await Promise.all([worker(),worker()]);
// Once per failed date, prioritized by recency, with a small per-run cap.
// A rate-limit response stops retries completely. Any unresolved date is
// discovered again next run because only successful records enter the cache.
if(!sourcePaused&&retries.length){
 await pause(1500);
 for(const day of retries.sort().reverse().slice(0,12)){
  if(sourcePaused)break;
  retryLater.add(day);
  try{await one(day,true);}catch(e){failures.set(day,e.message);}
 }
}
console.log('Official K index:',ready.size+'/'+dates.length+' dates ready; retained/seeded:',retained,'retry attempts:',retryLater.size);
if(failures.size)console.log('Unavailable (left blank):',[...failures].map(([d,e])=>d+' '+e).join('; '));
if(!ready.size)throw Error('no validated official archive; do not replace last deployment');
await fs.writeFile(out+'/manifest.json.tmp',JSON.stringify({schema:'boat-official-k-catalog/1.0',dates:[...ready].sort()})+'\n');
await fs.rename(out+'/manifest.json.tmp',out+'/manifest.json');
