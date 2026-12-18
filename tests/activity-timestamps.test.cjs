// Exercise the real timestamp helpers and midnight coordinator with a fixed clock.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
const between=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j)};
const code=[between('const zoneFor=','// A post is relevant'),between('function localDayNumber(','function commentRow('),between('function updateDay(){','setInterval(updateDay,')].join('\n');
function harness({start='2026-12-17T22:30:00Z',spots=[],nodes=[]}={}){
 let now=Date.parse(start);class Clock extends Date{static now(){return now}}
 const boot=new Function('Date','spots','nodes',`
 let user={id:'u'},busy=false,starting=false,sessionRenderedDay='',renderedDay='',tab='home';
 const main={querySelectorAll(selector){if(selector!=='time[data-post-zone]')throw Error('wrong selector');return nodes}};
 let renders=0;
 const updateSessionBadge=()=>{},updateRegionActivityHints=()=>{},render=()=>{renders++},refreshMapSessionActivity=()=>{};
 ${code}
 return {postTimestamp,sessionTimestamp,deviceZone,daySignature,updateDay,renders:()=>renders};
 `);
 return {...boot(Clock,spots,nodes),setNow:v=>{now=Date.parse(v)}};
}
test('Today and Yesterday depend on the spot local day rather than UTC or viewer location',()=>{
 const h=harness(),created='2026-12-17T12:00:00Z';
 assert.match(h.postTimestamp(created,'Europe/Rome'),/^Today, /);
 assert.match(h.postTimestamp(created,'Asia/Tokyo'),/^Yesterday, /);
 const same='2026-12-17T17:00:00Z';
 assert.match(h.postTimestamp(same,'Asia/Tokyo'),/^Today, /);
});
test('older and future posts retain absolute dates, including across daylight-saving change',()=>{
 const h=harness({start:'2026-03-29T22:15:00Z'}),zone='Europe/Rome';
 assert.match(h.postTimestamp('2026-03-29T21:15:00Z',zone),/^Yesterday, /);
 assert.match(h.postTimestamp('2026-03-29T22:01:00Z',zone),/^Today, /);
 for(const value of ['2026-03-28T15:00:00Z','2026-03-30T22:15:00Z']){
  assert.equal(h.postTimestamp(value,zone),new Date(value).toLocaleString(undefined,{timeZone:zone,dateStyle:'medium',timeStyle:'short'}));
 }
});
test('current-day sessions show Today and local time/fuso without a second calendar date; other dates stay unchanged',()=>{
 const h=harness(),zone='Europe/Rome',same='2026-12-17T15:30:00Z';
 const time={timeZone:zone,hour:'2-digit',minute:'2-digit',timeZoneName:'short'};
 assert.equal(h.sessionTimestamp(same,zone),'Today · '+new Date(same).toLocaleString(undefined,time));
 for(const value of ['2026-12-16T15:30:00Z','2026-12-18T15:30:00Z']){
  assert.equal(h.sessionTimestamp(value,zone),new Date(value).toLocaleString(undefined,{...time,weekday:'long',year:'numeric',month:'short',day:'numeric'}));
 }
});
test('open post timestamps change at local midnight without a render, even for Worldwide with no catalogue',()=>{
 // This test uses UTC as the device zone, and Rome as a physical spot zone.
 const original=process.env.TZ;process.env.TZ='UTC';
 try{
  const time=(value,zone)=>({dataset:{postZone:zone},textContent:'',getAttribute:key=>key==='datetime'?value:null});
  const local=time('2026-12-17T15:00:00Z','Europe/Rome'),global=time('2026-12-17T15:00:00Z','');
  const h=harness({start:'2026-12-17T22:59:00Z',spots:[{timezone:'Europe/Rome'}],nodes:[local,global]});
  h.updateDay();assert.match(local.textContent,/^Today, /);assert.match(global.textContent,/^Today, /);
  h.setNow('2026-12-17T23:01:00Z');h.updateDay();assert.match(local.textContent,/^Yesterday, /);assert.match(global.textContent,/^Today, /);
  h.setNow('2026-12-18T00:01:00Z');h.updateDay();assert.match(global.textContent,/^Yesterday, /);assert.equal(h.renders(),0);
  const worldwide=time('2026-12-17T15:00:00Z',''),empty=harness({start:'2026-12-17T23:59:00Z',nodes:[worldwide]});
  empty.updateDay();assert.match(worldwide.textContent,/^Today, /);
  empty.setNow('2026-12-18T00:01:00Z');empty.updateDay();assert.match(worldwide.textContent,/^Yesterday, /);assert.equal(empty.renders(),0);
 }finally{if(original===undefined)delete process.env.TZ;else process.env.TZ=original}
});
