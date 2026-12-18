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
 Array.from({length:100},(_,i)=>new Date(Date.parse(today+'T00:00:00Z')-(i+1)*86400000).toISOString().slice(0,10));
if(dates.length>100||!dates.every(d=>ctx.validDate101(d)&&d<today)||new Set(dates).size!==dates.length)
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
// Reparsed official K archives whose bytes match the previous public archive digest.
// Only complete missing race tables can be restored. A newer digest or a conflict
// leaves the whole day intact. The daily schedule and upstream request count stay unchanged.
const verifiedMissingRaces={"2026-11-06":{"archive_sha256":"9eb72f1b353df0d447886087377e525316654f4304a22af0e0c989ee09e8d82c","races":[["03",7,[["3619",1,"1",1,".16"],["4067",5,"2",4,".15"],["3455",6,"3",5,".22"],["4102",2,"4",2,".13"],["3812",3,"5",3,".18"],["5455",4,"K1",null,null]]]]},"2026-11-14":{"archive_sha256":"df7fa73cfd098bf0067d3dcf20d17c04c434988d8623f1e04b48ceef5f6c7105","races":[["22",10,[["3514",4,"1",3,".16"],["4525",2,"2",2,".09"],["4259",5,"3",4,".14"],["3876",6,"4",5,".13"],["4538",1,"5",1,".14"],["4042",3,"K1",null,null]]],["10",6,[["4092",1,"1",1,".21"],["4661",5,"2",3,".25"],["3303",4,"3",4,".25"],["5369",2,"4",2,".28"],["4615",3,"5",5,".28"],["3349",6,"K1",null,null]]],["03",12,[["4357",1,"1",1,".15"],["4729",3,"2",3,".12"],["4989",4,"3",4,".11"],["4089",5,"4",5,".09"],["3967",2,"5",2,".16"],["4931",6,"K1",null,null]]]]},"2026-11-22":{"archive_sha256":"ee5c31c63b92f5fafc1e0e709d3f3d21cf4f6c8229b3f9bbab3b3817a17fd173","races":[["04",1,[["3889",2,"1",1,".07"],["3454",4,"2",3,".13"],["4460",3,"3",2,".09"],["5382",5,"4",4,".15"],["5474",6,"5",5,".24"],["5242",1,"K1",null,null]]]]},"2026-11-24":{"archive_sha256":"95909e05dbbc1525d774c6e0e83cf181fde9cf950f8cb4533b08daa5f53904ee","races":[["12",3,[["5075",3,"1",3,".14"],["3519",4,"2",4,".23"],["5325",2,"3",2,".15"],["5367",1,"4",1,".16"],["5418",6,"5",5,".33"],["3349",5,"K1",null,null]]],["12",11,[["4064",1,"1",1,".11"],["3684",3,"2",2,".15"],["4051",5,"3",4,".26"],["5273",6,"4",5,".30"],["5063",4,"5",3,".13"],["3349",2,"K1",null,null]]]]},"2026-11-27":{"archive_sha256":"90704ab24d1a0f3ee039950dc3a67d6ecba8a2d17b52b775fc46ae5a30c199ba","races":[["24",5,[["4812",2,"1",1,".10"],["4330",3,"2",2,".08"],["5369",5,"3",4,".05"],["3949",6,"4",5,".08"],["3467",4,"5",3,".14"],["3471",1,"K1",null,null]]],["18",7,[["3946",3,"1",2,".16"],["3507",5,"2",4,".23"],["4466",4,"3",3,".18"],["4919",2,"4",1,".16"],["5464",6,"5",5,".20"],["3948",1,"K1",null,null]]],["17",12,[["4831",1,"1",1,".10"],["4817",6,"2",5,".16"],["4359",4,"3",3,".11"],["4269",3,"4",2,".11"],["3716",5,"5",4,".12"],["3717",2,"K1",null,null]]]]}};
function recoverVerifiedRaces(doc){
 const fix=Object.hasOwn(verifiedMissingRaces,doc.date)?verifiedMissingRaces[doc.date]:null;
 if(!fix||doc.archive_sha256!==fix.archive_sha256)return doc;
 const key=r=>r[0]+'/'+r[1], existing=new Map(doc.races.map(r=>[key(r),r]));
 if(fix.races.some(r=>existing.has(key(r))&&JSON.stringify(existing.get(key(r)))!==JSON.stringify(r)))return doc;
 const extra=fix.races.filter(r=>!existing.has(key(r)));
 if(!extra.length)return doc;
 const recovered={...doc,races:[...doc.races,...extra]};
 ctx.decodePublishedDaily171(recovered,doc.date);
 console.log('Restored verified race tables:',doc.date,extra.length);
 return recovered;
}
async function saveValidated(doc,day){
 ctx.decodePublishedDaily171(doc,day);
 doc=recoverVerifiedRaces(doc);
 const final=out+'/'+day+'.json';
 await fs.writeFile(final+'.tmp',JSON.stringify(doc)+'\n');
 await fs.rename(final+'.tmp',final);
 ready.add(day);
}
async function cached(day){
 try{
  const doc=JSON.parse(await fs.readFile(out+'/'+day+'.json','utf8'));
  ctx.decodePublishedDaily171(doc,day);
  const next=recoverVerifiedRaces(doc);
  if(next!==doc)await saveValidated(next,day);
  else ready.add(day);
  return true;
 }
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
