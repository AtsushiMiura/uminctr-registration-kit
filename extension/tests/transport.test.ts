import test from 'node:test';
import assert from 'node:assert/strict';
import {Transport} from '../src/transport';
import {assertUrl} from '../src/policy';
import {Stop, type Page} from '../src/model';

test('an unreadable tab requests a new action click rather than another host permission',async()=>{
 let injected=false;
 Object.assign(globalThis,{chrome:{tabs:{get:async()=>({id:1})},scripting:{executeScript:async()=>{injected=true;}}}});
 await assert.rejects(new Transport(1).read(),/tab_access_required/);
 assert.equal(injected,false);
});

test('malformed or unrelated URLs stop as outside scope',()=>{
 for(const url of ['', 'invalid', 'https://example.invalid/']) {
  assert.throws(()=>assertUrl(url),/outside_scope/);
 }
});
test('Busy after navigation stops immediately without retrying the request or polling again',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout']});
 for(const action of ['open','confirm','save','menu']){
  const calls:string[]=[];
  class BusyTransport extends Transport {
   async request(name:string){calls.push(name);if(name==='read')throw new Stop('server_busy_page');return {ok:true};}
  }
  const controller=new AbortController();
  const stopped=assert.rejects(new BusyTransport(1).navigate(action,{before:{documentId:'before'} as Page},controller.signal),/server_busy_page/);
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(200);
  await stopped;
  assert.deepEqual(calls,[action,'read']);
 }
});

test('stop while connecting prevents dispatch',async()=>{
 const controller=new AbortController();
 const transport=new Transport(1);
 transport.connect=async()=>controller.abort();
 await assert.rejects(transport.request('fill',{},controller.signal),{name:'AbortError'});
});
