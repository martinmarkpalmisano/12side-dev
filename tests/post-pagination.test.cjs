// Exercise the real post reader against a mock PostgREST table that can change between requests.
// The mock keeps timestamp microseconds and UUID ordering, rather than rounding through Date.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
const start=source.indexOf('const POST_FIELDS='),end=source.indexOf('// Track full catalogue writers',start);
assert.ok(start>=0&&end>start);
const code=source.slice(start,end);
const id=i=>'00000000-0000-0000-0000-'+String(i).padStart(12,'0');
const timestamp='2026-12-17T10:00:00.123456+00:00';
const post=(i,created_at=timestamp)=>({id:id(i),created_at,content:'Report '+i,comments:[],likes:[]});
const compare=(a,b)=>a.created_at>b.created_at?-1:a.created_at<b.created_at?1:a.id>b.id?-1:a.id<b.id?1:0;
const ordered=r=>r.slice().sort(compare);
const ids=r=>r.map(x=>x.id);
function harness(initial,{afterPage=()=>{},repeatPage=0,failPage=0}={}){
 let state=initial.slice(),previous=[],calls=[];
 const db={from(table){
  assert.equal(table,'posts');let filter=null,orders=[],fields;
  const q={
   select(value){fields=value;return q},
   order(column,option){orders.push([column,option.ascending]);return q},
   or(value){filter=value;return q},
   async range(a,b){
    assert.deepEqual(orders,[['created_at',false],['id',false]]);
    assert.match(fields,/comments\(/);assert.match(fields,/likes\(/);
    calls.push({a,b,filter});const n=calls.length;
    let available=ordered(state);
    if(filter){
     const m=filter.match(/^created_at\.lt\."([^"]+)",and\(created_at\.eq\."([^"]+)",id\.lt\."([^"]+)"\)$/);
     assert.ok(m,'compound PostgREST filter');assert.equal(m[1],m[2]);
     const cursor={created_at:m[1],id:m[3]};available=available.filter(x=>compare(x,cursor)>0);
    }
    const batch=available.slice(a,b+1);
    if(n===failPage)return {error:Error('simulated later-page network error')};
    if(n===repeatPage)return {data:previous};
    previous=batch.slice();afterPage(n,{add:r=>state.push(r),remove:i=>{state=state.filter(x=>x.id!==i)}});
    return {data:batch};
   }
  };return q;
 }};
 const checked=r=>{if(r.error)throw r.error;return r.data};
 const read=new Function('db','checked',code+'\nreturn fetchAllPosts;')(db,checked);
 return {read,calls,state:()=>state.slice()};
}
test('keyset preserves descending UUID ties and exact microsecond timestamps across three pages',async()=>{
 const initial=[...Array.from({length:110},(_,i)=>post(i+1,timestamp)),
  ...Array.from({length:110},(_,i)=>post(i+111,'2026-12-17T10:00:00.123455+00:00'))];
 const h=harness(initial);
 assert.deepEqual(ids(await h.read()),ids(ordered(initial)));
 assert.equal(h.calls.length,3);
 assert.deepEqual(h.calls.map(x=>[x.a,x.b]),[[0,99],[0,99],[0,99]]);
 assert.match(h.calls[1].filter,/123456\+00:00/);
 assert.match(h.calls[2].filter,/123455\+00:00/);
 assert.ok(h.calls[1].filter.includes(id(11)));
});
test('new publications above the cursor never duplicate existing posts and appear on the next refresh',async()=>{
 const initial=Array.from({length:150},(_,i)=>post(i+1)),newer=post(151,'2026-12-17T10:00:01.123456+00:00');
 const h=harness(initial,{afterPage:(n,db)=>{if(n===1)db.add(newer)}});
 const first=await h.read();
 assert.deepEqual(ids(first),ids(ordered(initial)));assert.equal(new Set(ids(first)).size,150);
 assert.deepEqual(ids(await h.read()),ids(ordered([...initial,newer])));
});
test('deleting an already-read post and the cursor row cannot skip an existing unread post',async()=>{
 const initial=Array.from({length:150},(_,i)=>post(i+1));
 const h=harness(initial,{afterPage:(n,db)=>{if(n===1){db.remove(id(150));db.remove(id(51));db.remove(id(25));}}});
 const first=await h.read();
 // Two deleted rows were already read; the deleted unread row is excluded.
 assert.deepEqual(ids(first),ids(ordered(initial.filter(r=>r.id!==id(25)))));
 assert.equal(new Set(ids(first)).size,first.length);
 assert.deepEqual(ids(await h.read()),ids(ordered(h.state())));
});
test('empty and exact-sized datasets terminate without a moving offset',async()=>{
 for(const size of [0,100,200]){
  const h=harness(Array.from({length:size},(_,i)=>post(i+1)));
  assert.equal((await h.read()).length,size);
  assert.equal(h.calls.length,size/100+1);
  assert.ok(h.calls.every(x=>x.a===0&&x.b===99));
 }
});
test('repeated or failed pages reject the incomplete read for the existing refresh fallback',async()=>{
 const initial=Array.from({length:150},(_,i)=>post(i+1));
 await assert.rejects(harness(initial,{repeatPage:2}).read(),/repeated ID/);
 await assert.rejects(harness(initial,{failPage:2}).read(),/simulated later-page/);
});
