const test=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../assets/refresh-client.js');
const TOKEN='test-only-placeholder';
const repo='https://api.github.com/repos/joehang1101/national-team-etf-flow';
const workflow=repo+'/actions/workflows/daily-refresh.yml';
function response(data,status=200,headers={}){return {ok:status>=200&&status<300,status,headers:{get:k=>headers[k]||null},json:async()=>data};}
function fixture(overrides={}){
  let time=100000,reads=0;
  const requests=[],events=[];
  const receipt={schema_version:1,run_id:'123',data_asof:'20261127',fingerprint:'same',message:'采集完成，日期仍为2026-11-27。'};
  const fetch=async(url,options={})=>{
    requests.push({url,options});
    if(overrides.fetch){const r=await overrides.fetch(url,options);if(r!==undefined)return r;}
    if(url==='https://api.github.com/user')return response({login:'joehang1101'});
    if(url===workflow+'/runs?branch=main&per_page=20')return response({workflow_runs:[]});
    if(url===workflow+'/dispatches')return response({workflow_run_id:123});
    if(url===repo+'/actions/runs/123'){
      const states=[{status:'queued'},{status:'in_progress'},{status:'completed',conclusion:'success'}];
      return response(states[Math.min(reads++,2)]);
    }
    if(url===repo+'/actions/runs/123/jobs')return response({jobs:[{steps:[{name:'运行刷新脚本',status:'in_progress'},{name:'发布网页',status:'queued'}]}]});
    if(url.startsWith('https://example.test/data/refresh_status.json'))return response(receipt);
    if(url.startsWith('https://example.test/data/manifest.json'))return response({data_asof:'20261127',snapshot_fingerprint:'same'});
    throw Error('Unexpected test request: '+url);
  };
  const client=create({fetch,sleep:async ms=>{time+=Math.max(1,ms);},now:()=>time,pollMs:1,maxMs:100000,
    statusURL:'https://example.test/data/refresh_status.json',requestId:()=> 'test-id',onProgress:p=>events.push(p),...overrides.options});
  return {client,requests,events,receipt};
}

test('dispatches once with explicit fresh data, waits for exact published receipt and never sends token to page host',async()=>{
  const f=fixture();
  const result=await f.client.start(TOKEN);
  const posts=f.requests.filter(r=>r.options.method==='POST');
  assert.equal(posts.length,1);
  assert.deepEqual(JSON.parse(posts[0].options.body),{ref:'main',inputs:{refresh_data:true,request_id:'test-id'}});
  assert.equal(posts[0].options.headers['X-GitHub-Api-Version'],'2026-03-10');
  assert.equal(result.status.data_asof,'20261127');
  assert.ok(f.events.some(e=>e.stage==='collecting'));
  assert.equal(f.events.at(-1).stage,'complete');
  assert.ok(f.requests.filter(r=>r.url.startsWith('https://example.test')).every(r=>!r.options.headers));
  assert.ok(f.events.every(e=>!JSON.stringify(e).includes(TOKEN)));
});

test('repeated clicks share one promise and cannot submit duplicate work',async()=>{
  const f=fixture();
  const a=f.client.start(TOKEN),b=f.client.start(TOKEN);
  assert.equal(a,b);await a;
  assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
});

test('other account cannot start a workflow',async()=>{
  const f=fixture({fetch:async url=>url.endsWith('/user')?response({login:'someone-else'}):undefined});
  await assert.rejects(f.client.start(TOKEN),e=>e.code==='owner');
  assert.equal(f.requests.filter(r=>r.options.method==='POST').length,0);
});

test('missing or expired token has a clear error and no dispatch',async()=>{
  const f=fixture({fetch:async()=>response({message:'irrelevant'},401)});
  await assert.rejects(f.client.start(''),e=>e.code==='auth');
  await assert.rejects(f.client.start(TOKEN),e=>e.code==='auth');
  assert.equal(f.requests.filter(r=>r.options.method==='POST').length,0);
});

test('existing webpage refresh is watched instead of duplicated',async()=>{
  const f=fixture({fetch:async url=>url===workflow+'/runs?branch=main&per_page=20'?response({workflow_runs:[{id:123,event:'workflow_dispatch',status:'queued',display_title:'网页更新 prior'}]}):undefined});
  await f.client.start(TOKEN);
  assert.equal(f.requests.filter(r=>r.options.method==='POST').length,0);
});

test('unrelated deploy-only run does not falsely satisfy a fresh-data request',async()=>{
  const f=fixture({fetch:async url=>url===workflow+'/runs?branch=main&per_page=20'?response({workflow_runs:[{id:999,event:'workflow_dispatch',status:'queued',display_title:'每日自动刷新国家队ETF报表'}]}):undefined});
  await f.client.start(TOKEN);
  assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
});

test('old API 204 fallback matches only the exact request ID',async()=>{
  const f=fixture({fetch:async(url,options)=>{
    if(url===workflow+'/dispatches')return response(null,204);
    if(url.includes('event=workflow_dispatch'))return response({workflow_runs:[
      {id:999,display_title:'网页更新 unrelated',created_at:new Date(100000).toISOString()},
      {id:123,display_title:'网页更新 test-id',created_at:new Date(100000).toISOString()}]});
  }});
  const result=await f.client.start(TOKEN);assert.equal(result.run.id,123);
});

test('failed workflow preserves report and never checks publication as success',async()=>{
  const f=fixture({fetch:async url=>url===repo+'/actions/runs/123'?response({status:'completed',conclusion:'failure'}):undefined});
  await assert.rejects(f.client.start(TOKEN),e=>e.code==='failed');
  assert.equal(f.requests.filter(r=>r.url.includes('refresh_status.json')).length,0);
  assert.ok(!f.events.some(e=>e.stage==='complete'));
});

test('permission and rate-limit errors are distinguished and raw server content is not exposed',async()=>{
  for(const [headers,code] of [[{},'permission'],[{'x-ratelimit-remaining':'0'},'rate']]){
    const f=fixture({fetch:async()=>response({message:TOKEN},403,headers)});
    await assert.rejects(f.client.start(TOKEN),e=>e.code===code&&!e.message.includes(TOKEN));
  }
});

test('ambiguous POST network error is not retried automatically',async()=>{
  const f=fixture({fetch:async url=>{if(url===workflow+'/dispatches')throw Error('network');}});
  await assert.rejects(f.client.start(TOKEN),e=>e.code==='network');
  assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
});

test('publication requires matching run, dataset fingerprint and date, not just green workflow',async()=>{
  let receipts=0,manifests=0;
  const f=fixture({fetch:async url=>{
    if(url.includes('refresh_status.json'))return response({schema_version:1,run_id:++receipts<2?'122':'123',data_asof:'20261127',fingerprint:'same',message:'完成'});
    if(url.includes('manifest.json'))return response({data_asof:'20261127',snapshot_fingerprint:++manifests<2?'old':'same'});
  }});
  await f.client.start(TOKEN);
  assert.equal(receipts,3);assert.equal(manifests,2);
});

test('unconfirmed publication never reports success',async()=>{
  const f=fixture({fetch:async url=>url.includes('refresh_status.json')?response({},404):undefined});
  await assert.rejects(f.client.start(TOKEN),e=>e.code==='publication');
  assert.ok(!f.events.some(e=>e.stage==='complete'));
});

test('resume only monitors the existing run and does not perform a write',async()=>{
  const f=fixture();await f.client.resume(123,'');
  assert.ok(f.requests.every(r=>r.options.method!=='POST'&&!r.options.headers?.Authorization));
});

test('watch timeout leaves the background task alone',async()=>{
  const f=fixture({fetch:async url=>url===repo+'/actions/runs/123'?response({status:'queued'}):undefined,options:{maxMs:3}});
  await assert.rejects(f.client.start(TOKEN),e=>e.code==='timeout');
  assert.ok(f.requests.every(r=>!r.url.endsWith('/cancel')));
});
