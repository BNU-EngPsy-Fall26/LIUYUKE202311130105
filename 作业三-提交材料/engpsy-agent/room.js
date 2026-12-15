(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const log = $('log'), q = $('q'), send = $('send'), reset = $('reset');
  const conversation=$('conversation'), layout=document.querySelector('.layout');
  const modes = {
    explain: {name:'解释概念', instruction:'直接解释概念，说明容易混淆之处，并列课件出处。', placeholder:'想了解哪个概念？例如：什么是选择性注意？'},
    check: {name:'检查理解', instruction:'检查用户自己的理解；正确就直接肯定，有错误才解释修正，不为补充而刻意挑错。', placeholder:'写下你的理解，让小预帮你核对……'},
    apply: {name:'分析场景', instruction:'用已提供的课程原理分析场景；区分设计预测和已验证效果。', placeholder:'描述一个界面或生活场景，一起用课程知识分析……'},
  };
  let messages = [], session = newSession(), busy = false, mode = 'explain';
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const nearLatest = () => conversation.scrollHeight-conversation.scrollTop-conversation.clientHeight<100;
  const scrollToLast = () => { conversation.scrollTop=conversation.scrollHeight; updateContextNavigation(); };
  function scrollToTurn(row) {
    if(!row)return;
    conversation.scrollTop+=row.getBoundingClientRect().top-conversation.getBoundingClientRect().top-16;
    updateContextNavigation();
  }
  function setSidebar(open,restoreFocus=false) {
    layout.classList.toggle('sidebar-open',open);
    $('sidebar-backdrop').hidden=!open;
    $('toggle-sidebar').setAttribute('aria-expanded',String(open));
    if(open)$('close-sidebar').focus({preventScroll:true});
    else if(restoreFocus)$('toggle-sidebar').focus({preventScroll:true});
  }
  function updateContextNavigation() {
    $('jump-latest').hidden=!log.children.length||nearLatest();
    const rows=[...log.querySelectorAll('.message.user')];
    const readingLine=conversation.getBoundingClientRect().top+conversation.clientHeight*.3;
    const current=rows.filter(row=>row.getBoundingClientRect().top<=readingLine).pop()||rows[0];
    $('turn-list').querySelectorAll('.turn-link').forEach(button=>button.setAttribute('aria-current',String(button.dataset.target===current?.id)));
  }
  function drawTurnList() {
    const rows=[...log.querySelectorAll('.message.user')];
    $('turn-list').replaceChildren();
    rows.forEach((row,index)=>{
      row.id='question-'+(index+1);
      const text=row.querySelector('.bubble').textContent;
      const button=document.createElement('button');button.type='button';button.className='turn-link';button.dataset.target=row.id;button.title=text;
      const number=document.createElement('span');number.className='turn-number';number.textContent=String(index+1).padStart(2,'0');
      const title=document.createElement('span');title.className='turn-title';title.textContent=text;
      button.append(number,title);
      button.onclick=()=>{scrollToTurn(row);setSidebar(false);if(window.matchMedia('(max-width:620px)').matches)conversation.focus({preventScroll:true});};
      $('turn-list').append(button);
    });
    $('turn-count').textContent=rows.length+' 条';$('turns-empty').hidden=rows.length>0;
    updateContextNavigation();
  }
  conversation.addEventListener('scroll',updateContextNavigation,{passive:true});
  $('jump-latest').addEventListener('click',scrollToLast);
  $('toggle-sidebar').addEventListener('click',()=>setSidebar(!layout.classList.contains('sidebar-open')));
  $('close-sidebar').addEventListener('click',()=>setSidebar(false,true));
  $('sidebar-backdrop').addEventListener('click',()=>setSidebar(false,true));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&layout.classList.contains('sidebar-open'))setSidebar(false,true);});
  window.addEventListener('resize',()=>{if(window.matchMedia('(min-width:621px)').matches)setSidebar(false);updateContextNavigation();});
  function setBusy(value) {
    busy = value; send.disabled = value; reset.disabled = value; q.disabled = value;
    document.querySelectorAll('.mode,[data-question]').forEach((b) => { b.disabled = value; });
    $('status').textContent = value ? '正在翻阅课件，请稍等…' : '准备好了，随时提问';
    $('status').classList.toggle('status-busy', value);
    log.setAttribute('aria-busy', String(value));
    send.firstChild.textContent = value ? '等待 ' : '发送 ';
  }
  function addMessage(kind, text) {
    $('welcome').hidden = true;
    const row = document.createElement('article'); row.className = 'message ' + kind;
    const avatar = document.createElement('span'); avatar.className = 'message-avatar'; avatar.textContent = kind === 'user' ? '你' : ''; avatar.setAttribute('aria-hidden','true');
    const body = document.createElement('div'); body.className = 'message-body';
    const name = document.createElement('div'); name.className = 'message-name'; name.textContent = kind === 'user' ? '你 · ' + modes[mode].name : '小预 · 课程助教';
    const bubble = document.createElement('div'); bubble.className = 'bubble'; bubble.innerHTML = renderReply(text);
    body.append(name,bubble); row.append(avatar,body); log.append(row);
    if(kind==='user')drawTurnList();
    scrollToLast();
    return {row,body,bubble};
  }
  function showReply(item, response) {
    const follow=nearLatest();
    item.row.classList.remove('waiting');
    const reply = splitAgentReply(response.reply);
    item.bubble.innerHTML = renderReply(reply.body);
    if (reply.sources.length) {
      const source = document.createElement('details'); source.className='reply-source';
      const summary = document.createElement('summary');
      const courseSources = reply.sources.filter(text => /\.pdf|PDF第|W\d{1,2}/i.test(text)).length;
      const heading = courseSources === reply.sources.length ? '课件出处' : courseSources === 0 ? '通用参考' : '参考出处';
      summary.textContent=heading + ' · ' + reply.sources.length + '处';
      const list = document.createElement('ul');
      reply.sources.forEach(text => { const line=document.createElement('li'); line.textContent=text; list.append(line); });
      source.append(summary,list); item.body.append(source);
    }
    const meta = document.createElement('div'); meta.className='message-meta';
    if (Number.isFinite(response.latency_ms)) meta.textContent = '本次回答用时 ' + (response.latency_ms/1000).toFixed(1) + ' 秒';
    item.body.append(meta);
    if (Number.isFinite(response.quota?.calls_left)) $('quota').textContent = '今天还可提问 ' + response.quota.calls_left + ' 次';
    // Keep the question and answer opening together; do not pull a reader out of history.
    if(follow)scrollToTurn([...log.querySelectorAll('.message.user')].pop());
    updateContextNavigation();
  }
  async function ask(rawText, reuseUser = false, selectedMode = mode) {
    if (busy) return;
    const text = String(rawText).trim(); if (!text) return;
    if (!CONFIG.PROJECT || CONFIG.PROJECT === 'ABC234') {
      const item = addMessage('error','尚未配置课程项目码，请先完成配置。'); return;
    }
    if (text.length > 7600) { addMessage('error','这段内容有些长，请缩短到7600字以内再发送。'); return; }
    const content = '【学习任务：' + modes[selectedMode].name + '】' + modes[selectedMode].instruction + '\n\n用户内容：\n' + text;
    messages.push({role:'user',content});
    if (!reuseUser) addMessage('user',text);
    const item = addMessage('bot','正在翻阅课件'); item.row.classList.add('waiting');
    const dots = document.createElement('span'); dots.className='dots'; dots.textContent='…'; item.bubble.append(dots);
    setBusy(true);
    try {
      const response = await askAgent(messages,{session});
      messages.push({role:'assistant',content:response.reply}); showReply(item,response);
    } catch (error) {
      const follow=nearLatest();
      messages.pop(); item.row.classList.remove('waiting'); item.row.classList.add('error');
      item.bubble.textContent = '这次没有收到回答：' + (error.message || '请稍后重试');
      const retry = document.createElement('button'); retry.type='button'; retry.className='retry'; retry.textContent='重新发送这条问题';
      retry.onclick = () => { if (busy) return; item.row.remove(); ask(text,true,selectedMode); };
      item.bubble.append(retry); if(follow)scrollToLast();updateContextNavigation();
    } finally { setBusy(false); q.focus({preventScroll:true}); }
  }
  $('f').addEventListener('submit',(event) => { event.preventDefault(); if (busy || !q.value.trim()) return; const text=q.value; q.value=''; ask(text); });
  q.addEventListener('keydown',(event) => { if (event.key==='Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!busy) $('f').requestSubmit(); } });
  reset.addEventListener('click',() => { if(busy) return; messages=[]; session=newSession(); log.replaceChildren(); drawTurnList();$('welcome').hidden=false;conversation.scrollTop=0; q.value=''; $('status').textContent='新的一页，重新开始'; q.focus({preventScroll:true}); });
  document.querySelectorAll('.mode').forEach((button) => button.addEventListener('click',() => {
    if (busy) return; mode=button.dataset.mode;
    document.querySelectorAll('.mode').forEach((other) => { const active=other===button; other.classList.toggle('active',active); other.setAttribute('aria-pressed',String(active)); });
    q.placeholder=modes[mode].placeholder; q.focus({preventScroll:true});
  }));
  document.querySelectorAll('[data-question]').forEach((button) => button.addEventListener('click',() => { if(busy) return; q.value=button.dataset.question; q.focus({preventScroll:true}); }));

  const data = window.COURSE_DATA;
  if (data) {
    for (const card of data.cards) {
      const button=document.createElement('button'); button.type='button'; button.className='chapter';
      const shortTitles={W01:'导论与交互设计',W02:'研究方法',W03:'信号检测基础',W04:'检测应用与警戒',W05:'选择性注意',W06:'搜索与并行加工',W07:'显示设计',W08:'空间与态势感知',W09:'工作记忆',W10:'工作负荷与多资源理论'};
      button.innerHTML='<span class="book-spine" aria-hidden="true"></span><span class="week">'+esc(card.week)+'</span><span>'+esc(shortTitles[card.week]||card.title)+'</span>';
      button.addEventListener('click',() => openLibrary(card.week)); $('chapters').append(button);
      const details=document.createElement('details'); details.className='knowledge-card'; details.id='card-'+card.week;
      const summary=document.createElement('summary'); summary.textContent=card.week+' · '+card.title; details.append(summary);
      const body=document.createElement('div'); body.className='knowledge-card-content';
      for(const concept of card.concepts) {
        const p=document.createElement('p'); const strong=document.createElement('strong'); strong.textContent=concept.term+'：';
        p.append(strong,document.createTextNode(concept.definition)); const source=document.createElement('span'); source.className='card-source';
        source.textContent=data.sources[concept.source].file+' · PDF第'+concept.pages.join('、')+'页'; p.append(source); body.append(p);
      }
      const warning=document.createElement('p'); warning.className='card-warning'; warning.textContent=card.pitfall; body.append(warning); details.append(body); $('library-cards').append(details);
    }
  }
  function openLibrary(week) {
    const dialog=$('library'); if (!dialog.open) dialog.showModal();
    if (week) { const card=$('card-'+week); if(card){card.open=true; card.scrollIntoView({block:'start'});} }
  }
  const design=window.AGENT_DESIGN;
  if(design) {
    $('about-content').innerHTML='<p class="draft-label">用户定义、人设与教学流程已确认 · 深挖 W09 工作记忆</p>'+
      '<section class="about-block"><h3>用户定义</h3><p>'+esc(design.target_user)+'</p><p>典型任务：'+esc(design.tasks.join('；'))+'。</p></section>'+
      '<section class="about-block"><h3>人设三件套</h3><p><strong>身份：</strong>'+esc(design.identity)+'</p><p><strong>语气：</strong>'+esc(design.tone)+'</p><p><strong>边界：</strong>'+esc(design.boundary)+'</p></section>'+
      '<section class="about-block"><h3>教学流程</h3><ol>'+design.workflow.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ol></section>'+
      '<section class="about-block"><h3>风险支持边界 · v2</h3><ol>'+design.crisis_rules.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ol></section>';
  }
  document.querySelectorAll('[data-open]').forEach(button=>button.addEventListener('click',()=>{if(button.dataset.open==='library')openLibrary();else $(button.dataset.open).showModal();}));
  document.querySelectorAll('dialog').forEach(dialog=>{dialog.querySelector('.dialog-close').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});});
})();
