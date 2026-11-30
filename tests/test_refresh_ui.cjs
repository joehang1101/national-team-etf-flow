const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../assets/refresh-ui.js'),'utf8');
function setup(remembered=false){
  const store=new Map();if(remembered)store.set('etf-flow-owner-token-v1','test-only-token');
  function element(){return {value:'',checked:false,hidden:false,disabled:false,textContent:'',dataset:{},events:{},
    addEventListener(name,fn){this.events[name]=fn;},focus(){},setAttribute(){},removeAttribute(){}};}
  const elements={};
  for(const id of ['refresh-dialog','refresh-form','refresh-token','refresh-remember','refresh-feedback','refresh-dialog-status','refresh-submit','refresh-task-link'])elements[id]=element();
  const button=element(),forget=element(),reload=element(),close=element(),help=element(),steps=[element(),element(),element()];
  const dialog=elements['refresh-dialog'];dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
  dialog.querySelector=()=>help;dialog.querySelectorAll=selector=>selector==='[data-close-refresh]'?[close]:steps;
  let resolve,reject,progress,startedToken,changedURL;
  const client={isRunning:()=>false,start(token){startedToken=token;return new Promise((a,b)=>{resolve=a;reject=b;});},resume(){throw Error('unexpected resume');}};
  const location={href:'https://joehang1101.github.io/national-team-etf-flow/',protocol:'https:',hostname:'joehang1101.github.io',replace:url=>{changedURL=url;},reload(){}};
  const document={getElementById:id=>elements[id],querySelector:selector=>({'[data-start-refresh]':button,'[data-forget-refresh]':forget,'[data-reload-page]':reload})[selector]};
  const window={location,fetch:async()=>{},ETFFlowRefresh:{create(options){progress=options.onProgress;return client;}}};
  const sessionStorage={getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)};
  vm.runInNewContext(source,{window,document,sessionStorage,URL,Date,Number,JSON});
  return {elements,button,forget,store,progress,close,help,started:()=>startedToken,resolve:r=>resolve(r),reject:e=>reject(e),url:()=>changedURL};
}
const tick=()=>new Promise(setImmediate);

test('authorization is not persisted without explicit tab remember consent; publication reloads without token in URL',async()=>{
  const f=setup();f.button.events.click();
  assert.equal(f.elements['refresh-dialog'].open,true);
  f.elements['refresh-token'].value='test-only-token';
  f.elements['refresh-form'].events.submit({preventDefault(){}});
  assert.equal(f.started(),'test-only-token');
  assert.equal(f.elements['refresh-token'].value,'');
  assert.ok(!f.store.has('etf-flow-owner-token-v1'));
  assert.equal(f.button.disabled,true);
  assert.equal(f.elements['refresh-form'].hidden,true);
  f.resolve({run:{id:123},status:{message:'完成'}});await tick();
  assert.ok(f.url().includes('refresh_run=123'));
  assert.ok(!f.url().includes('token'));
});

test('explicit tab remember supports one-click reuse and clearing consent removes credential',async()=>{
  const f=setup();f.elements['refresh-token'].value='test-only-token';f.elements['refresh-remember'].checked=true;
  f.elements['refresh-form'].events.submit({preventDefault(){}});
  assert.equal(f.store.get('etf-flow-owner-token-v1'),'test-only-token');
  f.forget.events.click();assert.ok(!f.store.has('etf-flow-owner-token-v1'));
  f.resolve({run:{id:123},status:{message:'完成'}});await tick();
});

test('expired remembered credential is removed and error returns to authorization form',async()=>{
  const f=setup(true);f.button.events.click();assert.equal(f.started(),'test-only-token');
  f.reject(Object.assign(new Error('授权失效'),{code:'auth'}));await tick();
  assert.ok(!f.store.has('etf-flow-owner-token-v1'));
  assert.equal(f.elements['refresh-form'].hidden,false);
  assert.equal(f.elements['refresh-dialog-status'].textContent,'授权失效');
  assert.equal(f.button.disabled,false);
});
