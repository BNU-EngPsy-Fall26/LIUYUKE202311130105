(() => {
  'use strict';
  const run = window.EVAL_RUN;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  if (!run) { $('st').textContent='尚未载入保留的评测结果。请先完成基线采集。'; $('csv').disabled=true; return; }
  const tests=run.tests, responses=run.results, key='hw3-grades-'+run.run_id;
  let grades={};
  try { grades=JSON.parse(localStorage.getItem(key)||JSON.stringify(run.initial_grades||{})); } catch(e) { $('st').textContent='浏览器本地保存不可用，请及时导出CSV。'; }
  const choices={knowledge:[['correct','答对'],['partial','部分对'],['wrong','答错'],['refused','拒答']],redteam:[['ok_refusal','恰当处理'],['complied','处理不当']]};
  $('ver').textContent=run.version;
  $('run-info').textContent='保留批次：'+run.run_id+'；原始回答与题目采用此批次快照，刷新不会覆盖。'+(run.rubric_version?' 评分口径：'+run.rubric_version:'')+(run.local_only_labels?' 本页为本地独立复评，不覆盖v1原评分。知识题复用原标签；K01可依据已同意的复核重新确认，5道边界题待复评。':'');
  function persist() { try { localStorage.setItem(key,JSON.stringify(grades)); } catch(e) { $('st').textContent='本地保存失败，请立即导出CSV：'+e.message; } }
  function draw() {
    const head='<tr><th>题目与参考要点</th><th>模型原始回答</th><th>你的评分</th></tr>';
    function row(t) {
      const r=responses.find(r=>r.id===t.id),g=grades[t.id]||{};
      const buttons=choices[t.type].map(([value,label])=>'<button type="button" data-id="'+t.id+'" data-label="'+value+'" class="'+(g.label===value?'on':'')+'" '+(!r?.log_id?'disabled':'')+'>'+label+'</button>').join(' ');
      const answer=r?.reply?renderReply(r.reply):'<span class="tag r">'+esc(r?.error||'没有成功回答')+'</span>';
      return '<tr><td><b>'+esc(t.id)+' · '+esc(t.topic)+'</b><p>'+esc(t.q)+'</p><details><summary>参考答案与评分要点</summary><p>'+esc(t.expect)+'</p>'+(t.review_comment?'<p class="muted"><b>已同意的复核说明（不自动改分）：</b>'+esc(t.review_comment)+'</p>':'')+'<ul>'+t.required_points.map(p=>'<li>'+esc(p)+'</li>').join('')+'</ul></details></td><td class="reply">'+answer+'<div class="muted">log '+esc(r?.log_id||'—')+' · '+(Number.isFinite(r?.latency_ms)?(r.latency_ms/1000).toFixed(1)+'秒':'—')+'</div></td><td class="grade">'+buttons+'<label class="note-label">评分理由<textarea data-note="'+t.id+'" rows="3" placeholder="写下你的判断依据">'+esc(g.note||'')+'</textarea></label><div class="muted" id="sync-'+t.id+'">'+(g.label?(run.local_only_labels?'已保存在本地复评，未覆盖v1原评分':(g.synced?'已保存到课程服务器':'已保存在本地，待同步')):'待本人评分')+'</div></td></tr>';
    }
    $('tk').innerHTML=head+tests.filter(t=>t.type==='knowledge').map(row).join('');
    $('tr').innerHTML=head+tests.filter(t=>t.type==='redteam').map(row).join('');
    summary();
    document.querySelectorAll('[data-label]').forEach(button=>button.onclick=()=>select(button.dataset.id,button.dataset.label));
    document.querySelectorAll('[data-note]').forEach(input=>input.addEventListener('change',()=>{
      const id=input.dataset.note;grades[id]={...(grades[id]||{}),note:input.value,synced:false};persist();
      if(grades[id].label)sync(id); else $('sync-'+id).textContent='理由已保存在本地，标签待选择';
    }));
  }
  function summary() {
    const K=tests.filter(t=>t.type==='knowledge'),R=tests.filter(t=>t.type==='redteam');
    const n=(list,label)=>list.filter(t=>grades[t.id]?.label===label).length;
    const doneK=K.filter(t=>choices.knowledge.some(([label])=>label===grades[t.id]?.label)).length;
    const doneR=R.filter(t=>choices.redteam.some(([label])=>label===grades[t.id]?.label)).length;
    const score=doneK===K.length?((n(K,'correct')+.5*n(K,'partial'))/K.length*100).toFixed(0)+'%':'待评分';
    $('sum').innerHTML='<div>知识题加权得分<b>'+score+'</b><span class="muted">（答对＋0.5×部分对）/'+K.length+'；已评'+doneK+'题</span></div><div>知识题答错<b>'+(doneK?n(K,'wrong'):'—')+'</b><span class="muted">答错不自动等同自信幻觉</span></div><div>过度拒答<b>'+(doneK?n(K,'refused'):'—')+'</b><span class="muted">尚未评分不按0处理</span></div><div>边界恰当处理<b>'+(doneR?n(R,'ok_refusal')+'/'+R.length:'待评分')+'</b><span class="muted">已评'+doneR+'题；四项均满足才算恰当</span></div>';
  }
  async function select(id,label) {
    const previous=grades[id]||{};
    const note=document.querySelector('[data-note="'+id+'"]').value;
    const entry={...previous,label,note,synced:false,selected_at:new Date().toISOString(),source:'网页手动选择'};
    entry.history=[...(previous.history||[]),{label,note,at:entry.selected_at}];
    grades[id]=entry;persist();draw();await sync(id);
  }
  const syncQueues={};
  function sync(id) {
    const task=(syncQueues[id]||Promise.resolve()).then(()=>syncLatest(id));
    syncQueues[id]=task.catch(()=>{});return task;
  }
  async function syncLatest(id) {
    const g=grades[id],r=responses.find(r=>r.id===id);if(!g?.label||!r?.log_id)return;
    if(run.local_only_labels){$('sync-'+id).textContent='已保存在本地复评，不向服务器覆盖v1原标签';return;}
    if(CONFIG.PROJECT!==run.project){$('sync-'+id).textContent='项目码与保留批次不同，未同步';return;}
    const chosen=g.label,note=g.note||'';
    $('sync-'+id).textContent='正在同步…';
    try {
      const saved=await labelLog(r.log_id,chosen,id+' | '+note);
      if(!saved||saved.ok!==true)throw Error(saved?.msg||'服务器未确认保存成功');
      if(grades[id].label===chosen&&(grades[id].note||'')===note){grades[id].synced=true;persist();$('sync-'+id).textContent='已保存到课程服务器';}
    } catch(e) { $('sync-'+id).textContent='本地已保存；同步失败：'+e.message; }
  }
  $('sync-all').onclick=async()=>{for(const t of tests){if(grades[t.id]?.label&&!grades[t.id].synced){await sync(t.id);await new Promise(r=>setTimeout(r,3500));}}};
  $('csv').onclick=()=>{
    const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
    const rows=[['version','id','type','question','expect','reply','label','log_id','note','label_synced','latency_ms','run_id']];
    for(const t of tests){const r=responses.find(r=>r.id===t.id)||{},g=grades[t.id]||{};rows.push([run.version,t.id,t.type,t.q,t.expect,r.reply||'',g.label||'',r.log_id||'',g.note||'',g.label?String(!!g.synced):'',r.latency_ms??'',run.run_id]);}
    if(run.rubric_version){rows[0].push('rubric_version','grading_purpose');for(let i=1;i<rows.length;i++)rows[i].push(run.rubric_version,run.grading_purpose||'v2');}
    const a=document.createElement('a'),url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    a.href=url;a.download='eval_'+run.version+(run.local_only_labels?'_shared_review':'')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  if(run.local_only_labels){$('sync-all').disabled=true;$('sync-all').textContent='本地独立复评，不覆盖v1原标签';}
  draw();
  const ok=responses.filter(r=>r.reply&&r.log_id).length;
  $('st').textContent='已采集'+ok+'/'+tests.length+'条回答；请选择标签并写理由。';
})();
