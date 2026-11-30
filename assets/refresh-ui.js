(function(){
  'use strict';
  var button=document.querySelector('[data-start-refresh]');
  if(!button||!window.ETFFlowRefresh)return;
  var dialog=document.getElementById('refresh-dialog');
  var form=document.getElementById('refresh-form');
  var input=document.getElementById('refresh-token');
  var remember=document.getElementById('refresh-remember');
  var status=document.getElementById('refresh-feedback');
  var detail=document.getElementById('refresh-dialog-status');
  var submit=document.getElementById('refresh-submit');
  var task=document.getElementById('refresh-task-link');
  var tokenKey='etf-flow-owner-token-v1';
  var stateKey='etf-flow-refresh-state-v1';
  var noteKey='etf-flow-refresh-note-v1';
  var token='';
  function load(key){try{return sessionStorage.getItem(key);}catch(e){return null;}}
  function save(key,value){try{sessionStorage.setItem(key,value);return true;}catch(e){return false;}}
  function remove(key){try{sessionStorage.removeItem(key);}catch(e){}}
  function message(text,failed){status.textContent=text;detail.textContent=text;status.dataset.error=failed?'true':'false';detail.dataset.error=failed?'true':'false';}
  function setBusy(busy){button.disabled=busy;submit.disabled=busy;input.disabled=busy;remember.disabled=busy;form.hidden=busy;dialog.querySelector('.refresh-help').hidden=busy;button.textContent=busy?'更新进行中…':'立即更新';}
  function progress(p){
    message(p.message,false);
    task.href=p.runURL;task.hidden=!p.runId;
    if(p.runId)save(stateKey,JSON.stringify({runId:p.runId,startedAt:Date.now()}));
    var order=['queued','collecting','publishing'];
    var index=p.stage==='complete'?3:order.indexOf(p.stage);
    dialog.querySelectorAll('[data-refresh-step]').forEach(function(el,i){el.dataset.state=i<index?'done':i===index?'current':'pending';});
  }
  var client=window.ETFFlowRefresh.create({fetch:window.fetch.bind(window),
    statusURL:new URL('data/refresh_status.json',window.location.href).href,onProgress:progress});
  function show(){
    if(!dialog.open){if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');}
    if(!token)input.focus();
  }
  function close(){input.value='';if(typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open');}
  function finish(result){
    remove(stateKey);
    save(noteKey,result.status.message);
    message(result.status.message,false);
    var url=new URL(window.location.href);url.searchParams.set('refresh_run',String(result.run.id));
    window.location.replace(url.href);
  }
  function failed(error){
    if(error.code==='auth'||error.code==='owner'||error.code==='permission'){
      token='';remove(tokenKey);remember.checked=false;
    }
    if(error.code!=='network'&&error.code!=='rate')remove(stateKey);
    message(error.code?error.message:'暂时无法完成更新，请查看任务记录后重试。',true);
    show();
  }
  async function run(resumeId){
    if(client.isRunning())return;
    if(!resumeId)show();
    setBusy(true);
    try{finish(resumeId?await client.resume(resumeId,token):await client.start(token));}
    catch(error){failed(error);}
    finally{setBusy(false);}
  }
  button.addEventListener('click',function(){
    if(window.location.protocol!=='https:'&&window.location.hostname!=='localhost'&&window.location.hostname!=='127.0.0.1'){
      message('请在已上线的HTTPS网页中使用立即更新。',true);return;
    }
    if(token){run();return;}
    show();
  });
  form.addEventListener('submit',function(event){
    event.preventDefault();
    if(client.isRunning())return;
    token=input.value.trim();input.value='';
    if(!token){message('请输入刚在GitHub生成的本项目授权令牌。',true);input.focus();return;}
    if(remember.checked){
      if(!save(tokenKey,token)){remember.checked=false;message('浏览器未允许标签页存储，本次授权仅在当前页面有效。',false);}
    }else remove(tokenKey);
    run();
  });
  dialog.querySelectorAll('[data-close-refresh]').forEach(function(el){el.addEventListener('click',close);});
  dialog.addEventListener('cancel',function(){input.value='';});
  document.querySelector('[data-forget-refresh]').addEventListener('click',function(){
    token='';input.value='';remember.checked=false;remove(tokenKey);
    message('已清除本标签页的更新授权。正在运行的后台任务会继续完成。',false);
  });
  document.querySelector('[data-reload-page]').addEventListener('click',function(){window.location.reload();});
  var savedToken=load(tokenKey);
  if(savedToken){token=savedToken;remember.checked=true;}
  var note=load(noteKey);
  if(note){message(note,false);remove(noteKey);}
  try{
    var pending=JSON.parse(load(stateKey)||'null');
    if(pending&&Number.isSafeInteger(pending.runId)&&Date.now()-pending.startedAt<35*60*1000)run(pending.runId);
    else remove(stateKey);
  }catch(e){remove(stateKey);}
})();
