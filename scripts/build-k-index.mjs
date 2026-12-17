import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';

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
if(!dest)throw Error('usage: node scripts/build-k-index.mjs DEST [--dates FILE] [--fixtures DIR]');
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
const ready=[], failures=[];
let cursor=0;
async function one(day){
 const url=ctx.kArchiveUrl112(day),file=out+'/'+day+'.json';
 try{
  ctx.decodePublishedDaily171(JSON.parse(await fs.readFile(file,'utf8')),day);
  ready.push(day);return;
 }catch{}
 const name='K'+day.replaceAll('-','').slice(2)+'.LZH';
 let raw;
 if(fixtures)raw=await fs.readFile(resolve(fixtures,name));
 else{
  const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  if(Number(res.headers.get('content-length'))>512000)throw Error('archive length');
  const reader=res.body.getReader(), chunks=[];
  let size=0;
  while(true){
   const part=await reader.read();if(part.done)break;
   size+=part.value.length;if(size>512000){await reader.cancel();throw Error('archive length');}
   chunks.push(part.value);
  }
  raw=Buffer.concat(chunks);
 }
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
 await fs.writeFile(file+'.tmp', JSON.stringify(json)+'\n');
 await fs.rename(file+'.tmp',file); ready.push(day);
}
async function worker(){
 while(cursor<dates.length){const date=dates[cursor++];try{await one(date);}catch(e){failures.push(date+' '+e.message);}}
}
await Promise.all([worker(),worker()]);
console.log('Official K index:',ready.length+'/'+dates.length+' dates ready');
if(failures.length) console.log('Unavailable (left blank):',failures.join('; '));
if(!ready.length)throw Error('no validated official archive; do not replace last deployment');
await fs.writeFile(out+'/manifest.json.tmp',JSON.stringify({schema:'boat-official-k-catalog/1.0',dates:ready.sort()})+'\n');
await fs.rename(out+'/manifest.json.tmp',out+'/manifest.json');
