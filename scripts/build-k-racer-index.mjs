// Create a small, shardable locator from the existing verified BOAT RACE K files.
// No new upstream requests and no additional scheduled job.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const [input,output,appPath='index.html']=process.argv.slice(2);
const html=fs.readFileSync(appPath,'utf8');
function section(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+a.length);if(i<0||j<=i)throw Error('Required K validation missing: '+a);return html.slice(i,j);}
const c=vm.createContext({});
vm.runInContext(section('const VENUES=','const BRANCHES=')+section('function validDate101(', 'function runOrder101(')+section('function kArchiveUrl112(', 'function parseDaily112(')+section('function decodePublishedDaily171(', 'async function autoPublishedDaily171('),c);
const manifest=JSON.parse(fs.readFileSync(path.join(input,'manifest.json'),'utf8'));
if(manifest.schema!=='boat-official-k-catalog/1.0'||!Array.isArray(manifest.dates)||manifest.dates.length>100||
 !manifest.dates.every(c.validDate101)||new Set(manifest.dates).size!==manifest.dates.length)throw Error('Invalid K catalog');
const dates=[...manifest.dates].sort(),buckets=new Map();
for(const [d,day] of dates.entries()){
 const raw=JSON.parse(fs.readFileSync(path.join(input,day+'.json'),'utf8'));
 const data=c.decodePublishedDaily171(raw,day);
 for(const [key,rows] of data.races){
  const [venue,race]=key.split('/');
  for(const id of rows.keys()){
   const s=id.slice(-2);
   if(!buckets.has(s))buckets.set(s,new Map());
   const people=buckets.get(s);
   if(!people.has(id))people.set(id,[]);
   people.get(id).push([d,venue,Number(race)]);
  }
 }
}
fs.mkdirSync(output,{recursive:true});
for(const [shard,people] of buckets){
 const doc={schema:'boat-official-k-racer-locator/1.0',shard,dates,athletes:Object.fromEntries(people)};
 const body=JSON.stringify(doc);
 if(Buffer.byteLength(body)>150000)throw Error('Oversize shard '+shard);
 fs.writeFileSync(path.join(output,shard+'.json'),body);
}
console.log('K racer locators:',buckets.size,'shards',dates.length,'dates');
