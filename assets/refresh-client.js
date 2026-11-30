/* Owner-authorized GitHub Actions client. Credentials go only to api.github.com. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.ETFFlowRefresh=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  var REPO='joehang1101/national-team-etf-flow';
  var WORKFLOW='daily-refresh.yml';
  var API='https://api.github.com';
  var BASE='/repos/'+REPO;
  var WORKFLOW_PATH=BASE+'/actions/workflows/'+WORKFLOW;
  var ACTIONS_URL='https://github.com/'+REPO+'/actions/workflows/'+WORKFLOW;
  function issue(code,message){var e=new Error(message);e.code=code;return e;}
  function create(options){
    options=options||{};
    var request=options.fetch||globalThis.fetch.bind(globalThis);
    var pause=options.sleep||function(ms){return new Promise(function(resolve){setTimeout(resolve,ms);});};
    var clock=options.now||Date.now;
    var notify=options.onProgress||function(){};
    var current=null;
    var pollMs=options.pollMs===undefined?12000:options.pollMs;
    var maxMs=options.maxMs===undefined?30*60*1000:options.maxMs;
    var statusURL=options.statusURL;
    function network(url,config){
      config=config||{};
      if(globalThis.AbortSignal&&globalThis.AbortSignal.timeout)config.signal=globalThis.AbortSignal.timeout(30000);
      return request(url,config);
    }
    function emit(stage,message,run){notify({stage:stage,message:message,runId:run&&run.id,runURL:run?'https://github.com/'+REPO+'/actions/runs/'+run.id:ACTIONS_URL});}
    async function api(path,token,method,body){
      var headers={'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2026-03-10'};
      if(token)headers.Authorization='Bearer '+token;
      if(body)headers['Content-Type']='application/json';
      var response;
      try{response=await network(API+path,{method:method||'GET',headers:headers,body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',redirect:'error'});}
      catch(e){throw issue('network',method==='POST'?'请求结果尚未确认，请先查看任务记录，避免重复启动。':'无法连接GitHub，请检查网络后再试。');}
      if(response.status===401)throw issue('auth','更新授权已过期或无效，请重新输入授权令牌。');
      if(response.status===403||response.status===429){
        if(response.status===429||response.headers.get('x-ratelimit-remaining')==='0')throw issue('rate','GitHub请求频率受限，请稍后重试或打开任务记录。');
        throw issue('permission','授权权限不足：请只选择本项目，并授予Actions的Read and write权限。');
      }
      if(response.status===404)throw issue('missing','未找到更新任务，或此授权无法访问本项目。');
      if(!response.ok)throw issue('github','GitHub未能处理本次请求（'+response.status+'），请查看任务记录。');
      return response.status===204?null:response.json();
    }
    function validRun(run){return run&&Number.isSafeInteger(run.id)&&run.id>0;}
    function requestID(){
      if(options.requestId)return options.requestId();
      if(globalThis.crypto&&globalThis.crypto.randomUUID)return globalThis.crypto.randomUUID();
      return String(clock())+'-'+Math.random().toString(36).slice(2);
    }
    async function findDispatched(token,id,started){
      for(var n=0;n<12;n++){
        var list=await api(WORKFLOW_PATH+'/runs?branch=main&event=workflow_dispatch&per_page=20',token);
        var run=(list.workflow_runs||[]).find(function(r){return r.display_title==='网页更新 '+id&&Date.parse(r.created_at)>=started-60000;});
        if(validRun(run))return run;
        await pause(pollMs);
      }
      throw issue('unlinked','GitHub已接受更新请求，但尚未取得任务编号。请查看任务记录，不要重复提交。');
    }
    async function waitForPublication(run){
      emit('publishing','采集任务已完成，正在确认新版网页已发布。',run);
      for(var n=0;n<24;n++){
        try{
          var url=new URL(statusURL);
          url.searchParams.set('run',String(run.id));url.searchParams.set('_',String(clock()));
          var response=await network(url.href,{cache:'no-store',credentials:'omit'});
          if(response.ok){
            var status=await response.json();
            if(String(status.run_id)===String(run.id)&&status.schema_version===1&&/^\d{8}$/.test(status.data_asof)){
              var manifestURL=new URL('manifest.json',statusURL);
              manifestURL.searchParams.set('_',String(clock()));
              var manifestResponse=await network(manifestURL.href,{cache:'no-store',credentials:'omit'});
              if(manifestResponse.ok){
                var manifest=await manifestResponse.json();
                if(manifest.data_asof===status.data_asof&&manifest.snapshot_fingerprint===status.fingerprint){
                  emit('complete',status.message,run);return {run:run,status:status};
                }
              }
            }
          }
        }catch(e){/* Publication can reach different CDN edges at different times. */}
        await pause(5000);
      }
      throw issue('publication','后台任务成功，但尚未确认网页缓存已更新。请稍后使用“仅刷新网页”或查看任务记录。');
    }
    async function watch(run,token){
      var deadline=clock()+maxMs;
      while(clock()<deadline){
        var data=await api(BASE+'/actions/runs/'+run.id,token);
        if(data.status==='completed'){
          if(data.conclusion!=='success')throw issue('failed','本次更新未完成（'+data.conclusion+'），已发布的数据继续保留。请查看任务记录。');
          return waitForPublication(run);
        }
        if(data.status==='queued'||data.status==='waiting'||data.status==='pending'||data.status==='requested'){
          emit('queued','更新已提交，正在等待GitHub开始运行；请勿重复点击。',run);
        }else{
          var jobs=await api(BASE+'/actions/runs/'+run.id+'/jobs',token);
          var steps=(jobs.jobs||[]).reduce(function(all,j){return all.concat(j.steps||[]);},[]);
          var publishing=steps.some(function(s){return /准备仅含网页|配置 GitHub Pages|上传网页|发布网页/.test(s.name)&&(s.status==='in_progress'||s.status==='completed');});
          emit(publishing?'publishing':'collecting',publishing?'采集计算已结束，正在发布网页。':'正在采集份额、净值和行情并重新计算，通常需要几分钟。',run);
        }
        await pause(pollMs);
      }
      throw issue('timeout','已停止等待，后台任务可能仍在运行。请查看任务记录，不必再次提交。');
    }
    async function startWork(token){
      if(!token||!token.trim())throw issue('auth','请输入本项目的GitHub更新授权令牌。');
      token=token.trim();
      emit('authorizing','正在核对仓库所有者授权。');
      var owner=await api('/user',token);
      if(typeof owner.login!=='string'||owner.login.toLowerCase()!=='joehang1101')throw issue('owner','此按钮仅供仓库所有者joehang1101授权使用。');
      var list=await api(WORKFLOW_PATH+'/runs?branch=main&per_page=20',token);
      var existing=(list.workflow_runs||[]).find(function(r){return r.status!=='completed'&&(r.event==='schedule'||(r.event==='workflow_dispatch'&&r.display_title.startsWith('网页更新 ')));});
      if(validRun(existing))return watch(existing,token);
      var id=requestID(),started=clock();
      emit('queued','正在提交一次新的采集任务。');
      var dispatched=await api(WORKFLOW_PATH+'/dispatches',token,'POST',{ref:'main',inputs:{refresh_data:true,request_id:id}});
      var run=dispatched&&Number.isSafeInteger(dispatched.workflow_run_id)?{id:dispatched.workflow_run_id}:null;
      if(!validRun(run))run=await findDispatched(token,id,started);
      return watch(run,token);
    }
    function single(work){
      if(current)return current;
      current=work().finally(function(){current=null;});
      return current;
    }
    return {start:function(token){return single(function(){return startWork(token);});},
      resume:function(runId,token){return single(function(){var run={id:Number(runId)};if(!validRun(run))throw issue('invalid','任务编号无效。');return watch(run,token||'');});},
      isRunning:function(){return !!current;}};
  }
  return {create:create,actionsURL:ACTIONS_URL};
});
