/* ===== FoxLab 应用逻辑 =====
   保留已验证的 AI 助教核心（agent.js/chat.js/config.js 的全局接口），在其上实现四分区学习系统。
   学习记录全部存 localStorage，不依赖后端、不建数据库。 */
(function () {
  'use strict';

  // ---------- 工具 ----------
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const now = () => Date.now();

  // ---------- Markdown 渲染（覆盖 chat.js 的 renderReply：先安全转义，再解析，绝不插入未经净化的模型 HTML）----------
  function mdInline(s) {   // s 已 HTML 转义
    return s.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  }
  function mdTable(lines) {
    const parse = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const head = parse(lines[0]); const rows = lines.slice(2).map(parse);
    let h = '<div class="md-table-wrap"><table><thead><tr>';
    head.forEach((c) => h += '<th>' + mdInline(esc(c)) + '</th>');
    h += '</tr></thead><tbody>';
    rows.forEach((r) => { h += '<tr>'; r.forEach((c) => h += '<td>' + mdInline(esc(c)) + '</td>'); h += '</tr>'; });
    return h + '</tbody></table></div>';
  }
  function renderMarkdown(text) {
    const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
    const out = []; let i = 0;
    const isTable = (l) => /^\|.*\|$/.test(l);
    const isSep = (l) => /^\|[\s:|-]+\|$/.test(l);
    const isHead = (l) => /^(#{1,6})\s+/.test(l);
    const isList = (l) => /^([-*+]|\d+\.)\s+/.test(l);
    const isCode = (l) => /^```/.test(l);
    while (i < lines.length) {
      const t = lines[i].trim();
      if (isCode(t)) {                                   // 围栏代码块
        const buf = []; i++;
        while (i < lines.length && !isCode(lines[i].trim())) { buf.push(lines[i]); i++; }
        i++; out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>'); continue;
      }
      if (isTable(t) && i + 1 < lines.length && isSep(lines[i + 1].trim())) {   // 表格
        const block = [];
        while (i < lines.length && isTable(lines[i].trim())) { block.push(lines[i]); i++; }
        out.push(mdTable(block)); continue;
      }
      const h = t.match(/^(#{1,6})\s+(.*)$/);            // 标题
      if (h) { out.push('<h' + h[1].length + '>' + mdInline(esc(h[2])) + '</h' + h[1].length + '>'); i++; continue; }
      if (isList(t)) {                                    // 列表
        const items = []; const ordered = /^\d+\./.test(t);
        while (i < lines.length && isList(lines[i].trim())) { items.push(lines[i].trim().replace(/^([-*+]|\d+\.)\s+/, '')); i++; }
        out.push('<' + (ordered ? 'ol' : 'ul') + '>' + items.map((x) => '<li>' + mdInline(esc(x)) + '</li>').join('') + '</' + (ordered ? 'ol' : 'ul') + '>'); continue;
      }
      if (!t) { i++; continue; }
      const para = [];                                    // 段落（保留段内换行为 <br>）
      while (i < lines.length) {
        const lt = lines[i].trim();
        if (!lt || isCode(lt) || isTable(lt) || isHead(lt) || isList(lt)) break;
        para.push(mdInline(esc(lt))); i++;
      }
      out.push('<p>' + para.join('<br>') + '</p>');
    }
    return out.join('');
  }
  window.renderReply = renderMarkdown;

  // ---------- 小狐狸 SVG（6 种状态，同一角色，统一风格）----------
  function accessory(state) {
    switch (state) {
      case 'reading':  // 阅读：抱着书本
        return `<g><path d="M22 96 h36 a4 4 0 0 1 4 4 v4 a4 4 0 0 0 -8 0 v-1" fill="#FFF4E8" stroke="#6B5B4F" stroke-width="1.6"/><path d="M22 96 h36 v8 h-36 z" fill="#F7D9C6"/><path d="M40 96 v8" stroke="#6B5B4F" stroke-width="1.2"/></g>`;
      case 'thinking': // 思考：好奇地想
        return `<g fill="#F2B84B"><circle cx="82" cy="20" r="3.6"/><circle cx="94" cy="13" r="2.8"/><circle cx="104" cy="9" r="2.1"/></g>`;
      case 'teaching': // 讲解：拿小教鞭
        return `<g><line x1="96" y1="28" x2="108" y2="78" stroke="#6B5B4F" stroke-width="3.4" stroke-linecap="round"/><circle cx="108" cy="78" r="4" fill="#F2B84B"/></g>`;
      case 'asking':   // 提问：拿题卡
        return `<g><rect x="82" y="66" width="24" height="18" rx="4" fill="#FFF4E8" stroke="#6B5B4F" stroke-width="1.8"/><text x="94" y="80" font-size="13" font-weight="700" text-anchor="middle" fill="#E9754C">?</text></g>`;
      case 'done':     // 完成：举起星星 + 抬爪
        return `<g><path d="M98 16 l2.4 5 5.4 .8 -3.9 3.8 .9 5.4 -4.8 -2.6 -4.8 2.6 .9 -5.4 -3.9 -3.8 5.4 -.8 z" fill="#F2B84B"/><circle cx="30" cy="86" r="7" fill="#FFF4E8"/></g>`;
      case 'unsure':   // 不确定：困惑但平静
        return `<g><text x="88" y="30" font-size="24" font-weight="700" text-anchor="middle" fill="#6B5B4F">?</text></g>`;
      default:
        return '';
    }
  }
  function foxSVG(state) {
    state = state || 'thinking';
    return `<svg class="fox" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      <path d="M30 42 L37 13 L57 34 Z" fill="#E9754C"/>
      <path d="M90 42 L83 13 L63 34 Z" fill="#E9754C"/>
      <path d="M34 38 L39 22 L52 33 Z" fill="#F2B0A0"/>
      <path d="M86 38 L81 22 L68 33 Z" fill="#F2B0A0"/>
      <ellipse cx="60" cy="62" rx="34" ry="32" fill="#E9754C"/>
      <ellipse cx="60" cy="74" rx="24" ry="18" fill="#FFF4E8"/>
      <circle cx="47" cy="58" r="3.2" fill="#4A3A30"/>
      <circle cx="73" cy="58" r="3.2" fill="#4A3A30"/>
      <circle cx="47" cy="58" r="8.5" fill="none" stroke="#6B5B4F" stroke-width="2.2"/>
      <circle cx="73" cy="58" r="8.5" fill="none" stroke="#6B5B4F" stroke-width="2.2"/>
      <path d="M55.5 58 L64.5 58" stroke="#6B5B4F" stroke-width="2.2"/>
      <ellipse cx="60" cy="68" rx="3.4" ry="2.6" fill="#4A3A30"/>
      <path d="M60 70.6 Q60 75.5 53 76.4 M60 70.6 Q60 75.5 67 76.4" stroke="#4A3A30" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      <ellipse cx="39" cy="70" rx="4" ry="2.6" fill="#F5B8A5" opacity=".7"/>
      <ellipse cx="81" cy="70" rx="4" ry="2.6" fill="#F5B8A5" opacity=".7"/>
      ${accessory(state)}
    </svg>`;
  }

  // ---------- 结构化知识数据（来自 knowledge-data.js）----------
  const CH = window.KNOWLEDGE_DATA || [];
  const ALL_ITEMS = [];
  CH.forEach((ch) => ch.items.forEach((it, i) => {
    it.week = ch.week; it.chTitle = ch.title; it.id = ch.week + '::' + i;
    ALL_ITEMS.push(it);
  }));
  const itemById = (id) => ALL_ITEMS.find((it) => it.id === id);
  const chapterByWeek = (w) => CH.find((c) => c.week === w);

  // ---------- 学习状态（localStorage）----------
  const KEY = 'foxlab.state.v1';
  const STATUS = { unknown: '不会', fuzzy: '模糊', mastered: '掌握' };
  function defaultState() {
    return { concepts: {}, chapters: {}, favorites: [], notes: [], recent: [], lastView: 'home' };
  }
  let storeOK = true;
  function loadState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return Object.assign(defaultState(), JSON.parse(raw));
    } catch (e) { storeOK = false; }
    return defaultState();
  }
  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); storeOK = true; }
    catch (e) { storeOK = false; toast('本地存储不可用，学习记录将不会保存'); }
  }
  const S = loadState();

  function touchRecent(type, id, label) {
    S.recent = S.recent.filter((r) => !(r.type === type && r.id === id));
    S.recent.unshift({ type, id, label, at: now() });
    S.recent = S.recent.slice(0, 20);
    saveState();
  }
  function setConceptStatus(id, status) {
    const it = itemById(id); if (!it) return;
    S.concepts[id] = { status, at: now(), n: it.n, week: it.week };
    saveState();
  }
  function conceptStatus(id) { return S.concepts[id] ? S.concepts[id].status : null; }

  // ---------- 路由 ----------
  const VIEWS = ['home', 'knowledge', 'review', 'records'];
  function switchView(id) {
    VIEWS.forEach((v) => $('#view-' + v).classList.toggle('active', v === id));
    $$('.nav-item[data-view]').forEach((n) => n.classList.toggle('on', n.dataset.view === id));
    S.lastView = id; saveState();
    if (id === 'home') renderHome();
    else if (id === 'knowledge') renderKnowledge();
    else if (id === 'review') renderReview();
    else if (id === 'records') renderRecords();
    window.scrollTo({ top: 0 });
  }

  // ---------- Toast / 弹窗 / 庆祝 ----------
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function confirmModal(title, text, onOK, okLabel) {
    const m = $('#modal-mask'); $('#modal-title').textContent = title; $('#modal-text').textContent = text;
    $('#modal-ok').textContent = okLabel || '确定'; $('#modal-ok').onclick = () => { closeModal(); onOK(); };
    m.classList.remove('hide');
  }
  function closeModal() { $('#modal-mask').classList.add('hide'); }
  function celebrate(el) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const stars = ['✦', '★', '✧'];
    stars.forEach((s, i) => {
      const sp = document.createElement('span'); sp.className = 'star'; sp.textContent = s;
      sp.style.left = (18 + i * 26) + '%'; sp.style.top = '18%'; sp.style.animationDelay = (i * 70) + 'ms';
      el.appendChild(sp); setTimeout(() => sp.remove(), 900);
    });
  }

  // ---------- 首页 ----------
  function renderHome() {
    const v = $('#home-content');
    const recent = S.recent.slice(0, 3);
    const sug = buildSuggestions();

    const recentHTML = recent.length
      ? recent.map((r) => `<button class="func-card" style="text-align:left" data-goto="${esc(r.type)}" data-id="${esc(r.id)}">
          <div class="t">${esc(r.label || '继续学习')}</div><div class="d">${r.type === 'chapter' ? '章节' : r.type === 'concept' ? '知识点' : '对话'} · 继续学习</div>
        </button>`).join('')
      : `<div class="empty"><div class="fox fox-md">${foxSVG('reading')}</div><div class="et">还没有学习记录</div><div class="ed">去知识库选一章，或直接和小狐聊聊，开始你的第一段学习。</div></div>`;

    const sugHTML = sug.length
      ? sug.map((s) => `<button class="func-card" style="text-align:left" data-goto="${esc(s.type)}" data-id="${esc(s.id)}">
          <div class="t">${esc(s.title)}</div><div class="d">${esc(s.reason)}</div>
        </button>`).join('')
      : `<div class="empty" style="padding:18px"><div class="ed">选择一个章节开始复习，或先和 AI 助教聊一聊，之后这里会出现针对性建议。</div></div>`;

    v.innerHTML = `
      <section class="hero-card">
        <div class="hero-left">
          <div class="hero-title">今天想学点<em>什么</em>？</div>
          <div class="hero-sub">和小狐一起，把复杂的知识慢慢弄懂。</div>
          <button class="btn btn-primary" id="start-btn">开始学习</button>
        </div>
        <div class="hero-fox fox-lg">${foxSVG('teaching')}</div>
      </section>

      <div class="section-head"><h2>快捷学习入口</h2></div>
      <div class="grid grid-4" id="quick">
        ${quickCard('understand', '理解概念', '从零开始，把概念讲明白', 'reading')}
        ${quickCard('case', '分析案例', '用真实人机交互场景练迁移', 'asking')}
        ${quickCard('guide', '引导式学习', '苏格拉底式一步步启发', 'thinking')}
        ${quickCard('direct', '直接解答', '直接给答案并讲清原理', 'teaching')}
      </div>

      <div class="section-head"><h2>最近学习</h2><span class="more" id="to-records-more">查看全部 →</span></div>
      <div class="grid grid-3" id="recent">${recentHTML}</div>

      <div class="section-head"><h2>今日建议</h2><span class="more">根据你的学习记录生成</span></div>
      <div class="grid grid-3" id="suggest">${sugHTML}</div>
    `;

    $('#start-btn').onclick = () => openChat('你好，我想开始学习工程心理学。请先了解我的基础，再决定怎么带我学。');
    $$('#quick .func-card').forEach((c) => c.onclick = () => {
      const k = c.dataset.k;
      openChat(QUICK_PROMPTS[k]);
    });
    $$('#recent [data-goto]').forEach((b) => b.onclick = () => goto(b.dataset.goto, b.dataset.id));
    $$('#suggest [data-goto]').forEach((b) => b.onclick = () => goto(b.dataset.goto, b.dataset.id));
    $('#to-records-more').onclick = () => switchView('records');
  }
  const QUICK_PROMPTS = {
    understand: '我想理解一个知识点，请先了解我的基础，再决定怎么讲。',
    case: '请用一个生活里的人机交互案例，帮我解释一个工程心理学理论。',
    guide: '我想用引导式学习：请你一步步提问启发我，不要直接给答案。',
    direct: '请直接给我完整答案，并解释清楚背后的原理。',
  };
  const FOLLOWUPS = {
    '深入讲解': '请把刚才的内容讲得更详细一些，补充必要的公式、推导和依据。',
    '换个案例': '换一个生活或人机交互案例，再帮我理解刚才的知识点。',
    '考考我': '出一道题考考我，检验我是否真的理解了刚才的内容。',
  };
  function quickCard(k, title, desc, fox) {
    return `<div class="func-card" data-k="${k}" role="button" tabindex="0" style="cursor:pointer">
      <div class="quick-icon">${foxSVG(fox)}</div>
      <div class="t">${title}</div><div class="d">${desc}</div>
    </div>`;
  }
  function goto(type, id) {
    if (type === 'chapter') { switchView('knowledge'); openChapter(id); }
    else if (type === 'concept') { switchView('knowledge'); openChapter(itemById(id).week, id); }
    else switchView('records');
  }
  function buildSuggestions() {
    const out = [];
    // 不会 → 优先；模糊 → 较高
    const unknown = ALL_ITEMS.filter((it) => conceptStatus(it.id) === 'unknown');
    const fuzzy = ALL_ITEMS.filter((it) => conceptStatus(it.id) === 'fuzzy');
    const mastered = ALL_ITEMS.filter((it) => conceptStatus(it.id) === 'mastered');
    const seen = new Set([...unknown, ...fuzzy, ...mastered].map((it) => it.week));
    const unvisited = CH.filter((c) => !S.chapters[c.week] && !seen.has(c.week));
    unknown.slice(0, 3).forEach((it) => out.push({ type: 'concept', id: it.id, title: '巩固：' + it.n, reason: '自评为「不会」，优先复习' }));
    fuzzy.slice(0, 2).forEach((it) => out.push({ type: 'concept', id: it.id, title: '再巩固：' + it.n, reason: '自评为「模糊」，值得再过一遍' }));
    if (!out.length) unvisited.slice(0, 2).forEach((c) => out.push({ type: 'chapter', id: c.week, title: '入门：' + c.title, reason: '尚未学习，建议先浏览' }));
    mastered.slice(0, 1).forEach((it) => out.push({ type: 'concept', id: it.id, title: '间隔回顾：' + it.n, reason: '已掌握，间隔回顾保持记忆' }));
    return out.slice(0, 4);
  }

  // ---------- AI 对话 ----------
  let messages = [], session = newSession();
  function renderChat() {
    const log = $('#chat-log'); log.innerHTML = '';
    const welcome = `<div class="msg"><div class="avatar">${foxSVG('thinking')}</div>
      <div><div class="bubble">你好，我是<b>小狐</b>，你的工程心理学学习伙伴。你可以问我任何 W01–W10 的课程问题，也可以说「帮我复习 W10」。<br><br>我会用引导式教学帮你理解，也会在你要求时直接讲解。遇到不确定的内容，我会主动说明并标注来源。</div>
      <div class="meta">对话会上传到课程服务器用于评估，请不要输入姓名、学号等个人信息。</div></div></div>`;
    log.innerHTML = welcome;
    if (!/^[A-Z0-9]{6}$/.test(window.CONFIG.PROJECT || '')) {
      addMsg('bot', '请先在 config.js 里把 PROJECT 改成你在 /hw3 页面得到的 6 位项目码。', true);
    }
  }
  function addMsg(cls, html, isErr) {
    const log = $('#chat-log');
    const d = document.createElement('div'); d.className = 'msg ' + cls;
    const av = cls === 'user' ? `<div class="avatar">${foxSVG('reading')}</div>` : `<div class="avatar">${foxSVG('thinking')}</div>`;
    d.innerHTML = av + `<div style="min-width:0"><div class="bubble" style="${isErr ? 'border-color:#F3DCD6;background:#FDF0EE;color:#B4552F' : ''}">${html}</div></div>`;
    log.appendChild(d); log.scrollTop = log.scrollHeight; return d;
  }
  function relatedLinks(reply) {
    const links = [];
    const seen = new Set();
    const weekMatches = reply.match(/W0[1-9]|W10/g) || [];
    weekMatches.forEach((w) => { const c = chapterByWeek(w); if (c && !seen.has(c.week)) { seen.add(c.week); links.push({ id: c.week, label: c.week + ' ' + c.title, type: 'chapter' }); } });
    ALL_ITEMS.forEach((it) => {
      if (it.n && it.n.length >= 4 && reply.includes(it.n) && !seen.has(it.id)) { seen.add(it.id); links.push({ id: it.id, label: it.n, type: 'concept' }); }
    });
    return links.slice(0, 3);
  }
  async function ask(text) {
    text = (text || '').trim(); if (!text) return;
    messages.push({ role: 'user', content: text });
    addMsg('user', renderReply(text));
    const wait = addMsg('bot', `<span class="thinking"><i></i><i></i><i></i></span>`);
    const send = $('#send'); if (send) send.disabled = true;
    try {
      const r = await askAgent(messages, { session });
      messages.push({ role: 'assistant', content: r.reply });
      let html = renderReply(r.reply);
      const rel = relatedLinks(r.reply);
      if (rel.length) html += `<div class="related-card">` + rel.map((l) =>
        `<button data-goto="${esc(l.type)}" data-id="${esc(l.id)}">📖 ${esc(l.label)} <span style="color:var(--muted-2)">→</span></button>`).join('') + `</div>`;
      html += `<div class="followup">` + Object.keys(FOLLOWUPS).map((k) => `<button data-f="${k}">${k}</button>`).join('') + `</div>`;
      wait.querySelector('.bubble').innerHTML = html + `<div class="meta">用时 ${(r.latency_ms / 1000).toFixed(1)} 秒 · 今天还可提问 ${r.quota.calls_left} 次</div>`;
      wait.querySelectorAll('[data-goto]').forEach((b) => b.onclick = () => goto(b.dataset.goto, b.dataset.id));
      wait.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => ask(FOLLOWUPS[b.dataset.f]));
    } catch (e) {
      messages.pop();
      wait.querySelector('.bubble').innerHTML = '出错了：' + esc(e.message);
      wait.querySelector('.bubble').style.cssText = 'border-color:#F3DCD6;background:#FDF0EE;color:#B4552F';
    } finally { if (send) send.disabled = false; }
  }
  function openChat(prompt) {
    switchView('home');
    const ta = $('#chat-input'); ta.value = prompt || '';
    setTimeout(() => { $('#chat-log').scrollTop = $('#chat-log').scrollHeight; ta.focus(); }, 60);
  }
  function quizWithFox(itemId) {
    const it = itemById(itemId); if (!it) return;
    switchView('home');
    ask('我想请你考考我关于「' + it.n + '」（' + it.week + '）的知识。请先出一道题问我，不要直接给答案，等我作答后再判断、解释和追问。');
  }
  function resetChat() {
    messages = []; session = newSession();
    if (typeof resetSessionMemory === 'function') resetSessionMemory();
    renderChat();
  }
  function saveNote() {
    const gaps = (window.SESSION_MEMORY && window.SESSION_MEMORY.gaps || []).map((g) => g.topic).join('、');
    const lv = (window.SESSION_MEMORY && window.SESSION_MEMORY.levels ? Object.entries(window.SESSION_MEMORY.levels).map(([k, v]) => k + '（' + v + '）').join('、') : '');
    const lastQ = [...messages].reverse().find((m) => m.role === 'user');
    $('#note-understood').value = lv ? ('本次涉及：' + lv) : '';
    $('#note-gap').value = gaps ? ('还需巩固：' + gaps) : '';
    $('#note-next').value = lastQ ? ('围绕「' + lastQ.content.slice(0, 40) + '」继续深入。') : '';
    $('#note-modal').classList.remove('hide');
  }
  function confirmSaveNote() {
    const note = {
      id: 'n' + now().toString(36), date: new Date().toLocaleString(),
      understood: $('#note-understood').value.trim(), gap: $('#note-gap').value.trim(), next: $('#note-next').value.trim(),
    };
    if (!note.understood && !note.gap && !note.next) { toast('笔记还是空的'); return; }
    S.notes.unshift(note); saveState(); $('#note-modal').classList.add('hide'); toast('小狐笔记已保存');
  }

  // ---------- 知识库 ----------
  let kbFilter = { q: '', cat: 'all' };
  const CAT_LABEL = { concept: '概念', study: '研究', confusion: '辨析', app: '应用' };
  function renderKnowledge() {
    const v = $('#view-knowledge');
    v.innerHTML = `
      <div class="section-head"><h2>知识库</h2><span class="more">W01–W10 · 与 AI 助教同一套课程知识</span></div>
      <div class="kb-toolbar">
        <input class="search" id="kb-search" placeholder="搜索概念、理论、实验…" value="${esc(kbFilter.q)}">
        <div class="mode-switch" id="kb-cat">
          ${['all', 'concept', 'study', 'confusion', 'app'].map((c) => `<button data-c="${c}" class="${kbFilter.cat === c ? 'on' : ''}">${{ all: '全部', concept: '概念', study: '研究', confusion: '辨析', app: '应用' }[c]}</button>`).join('')}
        </div>
      </div>
      <div class="kb-count" id="kb-count"></div>
      <div class="ch-grid" id="kb-grid"></div>`;
    $('#kb-search').oninput = (e) => { kbFilter.q = e.target.value; drawKbGrid(); };
    $$('#kb-cat button').forEach((b) => b.onclick = () => { kbFilter.cat = b.dataset.c; $$('#kb-cat button').forEach((x) => x.classList.toggle('on', x === b)); drawKbGrid(); });
    drawKbGrid();
  }
  function drawKbGrid() {
    const q = kbFilter.q.trim();
    const grid = $('#kb-grid');
    const countEl = $('#kb-count');
    if (kbFilter.cat === 'all') {
      // 章节总览
      const chapters = CH.filter((c) => !q || c.title.includes(q) || c.items.some((it) => it.n.includes(q) || (it.d || '').includes(q)));
      countEl.textContent = chapters.length ? `共 ${chapters.length} 章` : '';
      grid.innerHTML = chapters.map((c) => {
        const st = chapterAggregate(c.week);
        const statusPill = st === '未学习' ? '' : `<span class="pill ${st === '已完成复习' ? 'pill-g' : 'pill-y'}">${st}</span>`;
        return `<div class="ch ch-${c.color} ch-card" data-week="${c.week}">
          <div class="wk">${c.week}</div>
          <div class="tt">${esc(c.title)}</div>
          <div class="ds">${esc(c.intro)}</div>
          <div class="cnt">${c.items.length} 个知识点 ${statusPill}</div>
        </div>`;
      }).join('') || `<div class="empty" style="grid-column:1/-1"><div class="ed">没有匹配的章节，换个关键词试试。</div></div>`;
      $$('#kb-grid .ch-card').forEach((c) => c.onclick = () => openChapter(c.dataset.week));
    } else {
      // 跨章节知识点卡片
      const cat = kbFilter.cat;
      const items = ALL_ITEMS.filter((it) => it.cat === cat && (!q || it.n.includes(q) || (it.d || '').includes(q) || it.week.includes(q) || it.chTitle.includes(q)));
      countEl.textContent = items.length ? `共 ${items.length} 个「${CAT_LABEL[cat]}」知识点` : '';
      grid.innerHTML = items.map((it) => {
        const c = chapterByWeek(it.week);
        const st = conceptStatus(it.id);
        const statusPill = st ? `<span class="pill ${st === 'mastered' ? 'pill-g' : st === 'fuzzy' ? 'pill-y' : 'pill-w'}">${STATUS[st]}</span>` : '';
        return `<div class="ch ch-${c.color} ch-card" data-item="${it.id}">
          <div class="wk">${esc(it.week)} · ${CAT_LABEL[cat]} ${statusPill}</div>
          <div class="tt">${esc(it.n)}</div>
          <div class="ds">${esc(it.q)}</div>
        </div>`;
      }).join('') || `<div class="empty" style="grid-column:1/-1"><div class="ed">没有匹配的「${CAT_LABEL[cat]}」知识点，换个关键词试试。</div></div>`;
      $$('#kb-grid [data-item]').forEach((c) => c.onclick = () => { const it = itemById(c.dataset.item); openChapter(it.week, it.id); });
    }
  }
  function chapterAggregate(week) {
    const ch = chapterByWeek(week);
    const rated = ch.items.filter((it) => conceptStatus(it.id)).map((it) => conceptStatus(it.id));
    if (!rated.length && !S.chapters[week]) return '未学习';
    if (!rated.length) return '未学习';
    if (rated.every((s) => s === 'mastered')) return '已完成复习';
    return '待巩固';
  }

  let currentChapter = null, currentMode = 'quick';
  function openChapter(week, focusItemId) {
    const c = chapterByWeek(week); if (!c) return;
    currentChapter = week; currentMode = 'quick';
    S.chapters[week] = { at: now() }; saveState(); touchRecent('chapter', week, c.week + ' ' + c.title);
    const v = $('#view-knowledge');
    v.innerHTML = `
      <button class="back" id="kb-back">← 返回章节列表</button>
      <section class="hero-card" style="padding:26px 30px">
        <div class="hero-left">
          <div class="pill pill-w">${c.week}</div>
          <div class="hero-title" style="font-size:26px;margin-top:8px">${esc(c.title)}</div>
          <div class="hero-sub" style="font-size:15px;margin-bottom:0">${esc(c.intro)}</div>
        </div>
        <div class="hero-fox fox-md" style="flex:0 0 auto">${foxSVG('reading')}</div>
      </section>
      <div class="content-card" style="margin-top:16px">
        <div class="khead"><h3 style="font-size:18px">知识框架</h3></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
          ${c.items.map((it, i) => `<button class="pill pill-m" data-id="${it.id}">${esc(it.n)}</button>`).join('')}
        </div>
        <div class="kcard-actions" style="margin-top:14px">
          <button class="btn btn-soft" id="ch-ask">问问小狐</button>
          <button class="btn btn-ghost" id="ch-review">复习本章</button>
        </div>
      </div>
      <div class="section-head"><h2>知识点</h2>
        <div class="mode-switch" id="mode-sw"><button data-m="quick" class="on">快速理解</button><button data-m="deep">深入学习</button></div>
      </div>
      <div id="kcards"></div>`;
    $('#kb-back').onclick = () => renderKnowledge();
    $('#ch-ask').onclick = () => openChat('我想学习「' + c.title + '」（' + c.week + '）。请先了解我的基础，再决定怎么讲。');
    $('#ch-review').onclick = () => startReviewDeck(week);
    $$('#mode-sw button').forEach((b) => b.onclick = () => { currentMode = b.dataset.m; $$('#mode-sw button').forEach((x) => x.classList.toggle('on', x === b)); drawKcards(c); });
    $$('[data-id]').forEach((b) => b.onclick = () => { const el = document.getElementById('k-' + b.dataset.id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    drawKcards(c, focusItemId);
  }
  function drawKcards(c, focusItemId) {
    const wrap = $('#kcards');
    wrap.innerHTML = c.items.map((it, i) => {
      const st = conceptStatus(it.id);
      const catLabel = { concept: '概念', study: '研究', confusion: '辨析', app: '应用' }[it.cat] || '概念';
      const statusPill = st ? `<span class="pill ${st === 'mastered' ? 'pill-g' : st === 'fuzzy' ? 'pill-y' : 'pill-w'}">${STATUS[st]}</span>` : '';
      const body = currentMode === 'quick'
        ? `<div class="q">${esc(it.q)}</div><div class="src">${esc(it.week)} · ${esc(catLabel)}</div>`
        : `<div class="q">${esc(it.q)}</div><div class="d">${esc(it.d)}</div><div class="src">来源：${esc(c.source)}</div>`;
      return `<div class="content-card kcard" id="k-${it.id}" ${focusItemId === it.id ? 'style="outline:2px solid var(--fox)"' : ''}>
        <div class="khead"><div class="kn">${esc(it.n)} ${statusPill}</div><div class="ktag">${esc(catLabel)}</div></div>
        <div class="kbody">${body}</div>
        <div class="kcard-actions">
          <button class="btn btn-soft" data-ask="${it.id}">问问小狐</button>
          <button class="btn btn-ghost" data-quiz="${it.id}">考考我</button>
          <button class="btn btn-ghost" data-fav="${it.id}">${S.favorites.includes(it.id) ? '已加入复习 ✓' : '加入复习'}</button>
        </div>
      </div>`;
    }).join('');
    $$('#kcards [data-ask]').forEach((b) => b.onclick = () => openChat('我想理解「' + itemById(b.dataset.ask).n + '」（' + itemById(b.dataset.ask).week + '）。请讲解这个概念。'));
    $$('#kcards [data-quiz]').forEach((b) => b.onclick = () => quizWithFox(b.dataset.quiz));
    $$('#kcards [data-fav]').forEach((b) => b.onclick = () => {
      const id = b.dataset.fav; const i = S.favorites.indexOf(id);
      if (i >= 0) { S.favorites.splice(i, 1); toast('已从复习移除'); } else { S.favorites.push(id); toast('已加入复习'); }
      saveState(); drawKcards(c);
    });
  }

  // ---------- 复习中心 ----------
  function renderReview() {
    const v = $('#view-review');
    const favs = S.favorites.map(itemById).filter(Boolean);
    const sug = buildSuggestions();
    const cases = [
      { id: 'case-btn', n: '按钮设计与误操作', w: 'W01', prompt: '按钮设计（W01 形状编码）' },
      { id: 'case-sdt', n: '信号检测与报警系统', w: 'W03/W04', prompt: '信号检测论与报警系统' },
      { id: 'case-vig', n: '警戒任务', w: 'W04', prompt: '警戒衰退' },
      { id: 'case-sa', n: '态势感知', w: 'W08', prompt: '态势感知三层' },
      { id: 'case-vis', n: '视觉信息呈现', w: 'W07', prompt: '显示设计与视觉编码' },
    ];
    v.innerHTML = `
      <div class="section-head"><h2>复习中心</h2><span class="more">主动回忆比反复阅读更有效</span></div>
      <section class="hero-card" style="padding:26px 30px">
        <div class="hero-left">
          <div class="hero-title" style="font-size:26px">今日推荐</div>
          <div class="hero-sub" style="font-size:14.5px;margin-bottom:0">根据你的学习记录：优先「不会」，其次「模糊」，掌握的内容间隔回顾。</div>
        </div>
        <div class="hero-fox fox-md">${foxSVG('asking')}</div>
      </section>
      <div class="grid grid-3" style="margin-top:16px" id="rev-suggest">
        ${sug.length ? sug.map((s) => `<button class="func-card" style="text-align:left" data-goto="${esc(s.type)}" data-id="${esc(s.id)}"><div class="t">${esc(s.title)}</div><div class="d">${esc(s.reason)}</div></button>`).join('') : `<div class="empty" style="grid-column:1/-1"><div class="et">选择一个章节开始复习</div><div class="ed">还没有自评记录，下面选一章开始第一轮。</div></div>`}
      </div>

      <div class="section-head"><h2>快速复习（翻转卡）</h2></div>
      <div class="grid grid-2" id="rev-quick"></div>

      <div class="section-head"><h2>深度理解（AI 引导）</h2></div>
      <div class="grid grid-2" id="rev-deep"></div>

      <div class="section-head"><h2>工程心理学案例练习</h2></div>
      <div class="grid grid-2" id="rev-case"></div>`;

    $('#rev-quick').innerHTML = CH.map((c) => `<button class="func-card" style="text-align:left" data-rev="${c.week}"><div class="t">${esc(c.title)}</div><div class="d">${esc(c.intro)}</div></button>`).join('');
    $('#rev-deep').innerHTML = CH.map((c) => `<button class="func-card" style="text-align:left" data-deep="${c.week}"><div class="t">${esc(c.title)} · 深度理解</div><div class="d">先想一想 → 逐步探索 → 换个情境 → 学习小结</div></button>`).join('');
    $('#rev-case').innerHTML = cases.map((cs) => `<button class="func-card" style="text-align:left" data-case="${esc(cs.prompt)}"><div class="t">${esc(cs.n)}</div><div class="d">${esc(cs.w)} · 先尝试分析，再由 AI 引导</div></button>`).join('');

    $$('#rev-suggest [data-goto]').forEach((b) => b.onclick = () => goto(b.dataset.goto, b.dataset.id));
    $$('#rev-quick [data-rev]').forEach((b) => b.onclick = () => startReviewDeck(b.dataset.rev));
    $$('#rev-deep [data-deep]').forEach((b) => b.onclick = () => openChat('我想对「' + chapterByWeek(b.dataset.deep).title + '」做深度理解。请用引导式教学：先让我想一想，再逐步探索，然后换个情境，最后做学习小结。'));
    $$('#rev-case [data-case]').forEach((b) => b.onclick = () => openChat('我们做一个案例分析：「' + b.dataset.case + '」。请先让我自己尝试分析，再给我提示和引导，不要一上来就给完整答案。'));
  }

  // 翻转卡复习
  let deck = null;
  function startReviewDeck(week, focusId) {
    let items;
    if (focusId) items = [itemById(focusId)];
    else if (week) items = chapterByWeek(week).items.slice();
    else { items = buildSuggestions().filter((s) => s.type === 'concept').map((s) => itemById(s.id)).filter(Boolean); if (!items.length) items = ALL_ITEMS.slice(); }
    if (!items.length) { toast('没有可复习的内容'); return; }
    deck = { items, i: 0, done: 0, results: [] };
    switchView('review');   // 从知识库「复习本章」/记录「去复习」等视图跳转时，确保复习视图可见
    renderDeck();
  }
  function renderDeck() {
    const v = $('#view-review');
    const it = deck.items[deck.i];
    const q = `请回忆「${it.n}」（${it.week}）：它的核心内容是什么？`;
    const total = deck.items.length, cur = deck.i + 1;
    v.innerHTML = `
      <button class="back" id="deck-back">← 退出复习</button>
      <div class="review-deck">
        <div class="progress"><i style="width:${(deck.done / total * 100)}%"></i></div>
        <div class="progress-meta"><span>第 ${cur} / ${total} 题</span><span>已完成 ${deck.done} 题</span></div>
        <div class="flip" id="flip">
          <div class="flip-inner">
            <div class="flip-face flip-front"><div class="q-label">回忆题 · ${esc(it.week)}</div><div class="q-text">${esc(q)}</div><div style="margin-top:18px;color:var(--muted-2);font-size:13px">先自己回忆，再点下方翻卡看答案</div></div>
            <div class="flip-face flip-back"><div class="q-label">答案</div><div class="a-text"><b>${esc(it.q)}</b><br><br>${esc(it.d)}<br><br><span style="color:var(--muted-2);font-size:12.5px">来源：${esc(it.week)} · ${esc(it.chTitle)}</span></div></div>
          </div>
        </div>
        <div class="rate-row" id="rate" style="visibility:hidden">
          <button class="rate-btn rate-0" data-r="unknown">不会</button>
          <button class="rate-btn rate-1" data-r="fuzzy">模糊</button>
          <button class="rate-btn rate-2" data-r="mastered">掌握</button>
        </div>
        <div style="text-align:center;margin-top:14px"><button class="btn btn-ghost" id="flip-btn">翻卡看答案</button></div>
      </div>`;
    $('#deck-back').onclick = () => renderReview();
    const flip = $('#flip');
    $('#flip-btn').onclick = () => { flip.classList.add('flipped'); $('#flip-btn').style.display = 'none'; $('#rate').style.visibility = 'visible'; };
    $$('#rate [data-r]').forEach((b) => b.onclick = () => {
      setConceptStatus(it.id, b.dataset.r);
      deck.results.push({ id: it.id, r: b.dataset.r }); deck.done++;
      if (b.dataset.r === 'mastered') celebrate(b);
      deck.i++;
      if (deck.i >= deck.items.length) { finishDeck(); } else renderDeck();
    });
  }
  function finishDeck() {
    const v = $('#view-review');
    const stats = deck.results.reduce((a, r) => { a[r.r] = (a[r.r] || 0) + 1; return a; }, {});
    v.innerHTML = `
      <div class="review-deck" style="text-align:center">
        <div class="fox fox-lg" style="margin:0 auto">${foxSVG('done')}</div>
        <h2 style="margin-top:10px">本轮复习完成！</h2>
        <p style="color:var(--muted);margin:10px 0 20px">共 ${deck.items.length} 题 · 掌握 ${stats.mastered || 0} · 模糊 ${stats.fuzzy || 0} · 不会 ${stats.unknown || 0}</p>
        <div class="btn-row" style="justify-content:center;gap:10px;display:flex">
          <button class="btn btn-primary" id="deck-again">再复习一遍「不会」的</button>
          <button class="btn btn-ghost" id="deck-home">返回复习中心</button>
        </div>
      </div>`;
    $('#deck-home').onclick = () => renderReview();
    $('#deck-again').onclick = () => { const ids = deck.results.filter((r) => r.r !== 'mastered').map((r) => r.id); if (!ids.length) { toast('都已掌握！'); return; } deck = { items: ids.map(itemById).filter(Boolean), i: 0, done: 0, results: [] }; renderDeck(); };
  }

  // ---------- 学习记录 ----------
  function renderRecords() {
    const v = $('#view-records');
    const rated = ALL_ITEMS.filter((it) => conceptStatus(it.id));
    const nMastered = rated.filter((it) => conceptStatus(it.id) === 'mastered').length;
    const nFuzzy = rated.filter((it) => conceptStatus(it.id) === 'fuzzy').length;
    const nUnknown = rated.filter((it) => conceptStatus(it.id) === 'unknown').length;
    const weak = ALL_ITEMS.filter((it) => ['unknown', 'fuzzy'].includes(conceptStatus(it.id)));

    v.innerHTML = `
      <div class="section-head"><h2>学习记录</h2><span class="more" id="rec-export">导出</span> · <span class="more" id="rec-import">导入</span> · <span class="more" id="rec-clear" style="color:var(--danger)">清空</span></div>

      <div class="stat-grid">
        <div class="stat"><b>${rated.length}</b><span>已自评知识点</span></div>
        <div class="stat"><b>${nMastered}</b><span>掌握</span></div>
        <div class="stat"><b>${nFuzzy}</b><span>模糊</span></div>
        <div class="stat"><b>${nUnknown}</b><span>不会（待巩固）</span></div>
        <div class="stat"><b>${S.notes.length}</b><span>小狐笔记</span></div>
      </div>

      <div class="section-head"><h2>知识掌握地图</h2></div>
      <div class="map" id="map"></div>

      <div class="section-head"><h2>错题与薄弱点</h2></div>
      <div id="weak"></div>

      <div class="section-head"><h2>小狐笔记</h2></div>
      <div id="notes"></div>`;

    $('#map').innerHTML = CH.map((c) => {
      const st = chapterAggregate(c.week);
      const dot = st === '已完成复习' ? 'dot-mastered' : st === '待巩固' ? 'dot-fuzzy' : 'dot-unknown';
      return `<div class="map-cell" data-week="${c.week}" style="cursor:pointer"><span class="dot ${dot}"></span><div><div class="wk">${c.week} ${esc(c.title.slice(0, 12))}</div><div class="st">${st}</div></div></div>`;
    }).join('');
    $$('#map .map-cell').forEach((c) => c.onclick = () => { switchView('knowledge'); openChapter(c.dataset.week); });

    $('#weak').innerHTML = weak.length
      ? weak.slice(0, 10).map((it) => `<div class="content-card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin:10px 0">
          <div><b>${esc(it.n)}</b> <span class="pill ${conceptStatus(it.id) === 'unknown' ? 'pill-w' : 'pill-y'}">${STATUS[conceptStatus(it.id)]}</span><div style="font-size:12.5px;color:var(--muted)">${esc(it.week)} · ${esc(it.chTitle)}</div></div>
          <div style="display:flex;gap:8px"><button class="btn btn-soft" style="height:38px;padding:0 14px;font-size:13px" data-learn="${it.id}">去复习</button></div>
        </div>`).join('')
      : `<div class="empty"><div class="ed">暂无薄弱点。去做一轮快速复习，或自评几个知识点。</div></div>`;
    $$('#weak [data-learn]').forEach((b) => b.onclick = () => startReviewDeck(null, b.dataset.learn));

    $('#notes').innerHTML = S.notes.length
      ? S.notes.map((n) => `<div class="note-card"><div class="nh"><b>${esc(n.date)}</b><button class="icon-btn" data-del="${n.id}" style="width:34px;height:34px">✕</button></div>
          <div class="nb">${n.understood ? '<b>理解了</b>：' + esc(n.understood) + '<br>' : ''}${n.gap ? '<b>还需巩固</b>：' + esc(n.gap) + '<br>' : ''}${n.next ? '<b>下一步</b>：' + esc(n.next) : ''}</div></div>`).join('')
      : `<div class="empty"><div class="fox fox-md">${foxSVG('reading')}</div><div class="et">还没有笔记</div><div class="ed">在对话里点「保存小狐笔记」，把学到的东西记下来。</div></div>`;
    $$('#notes [data-del]').forEach((b) => b.onclick = () => { S.notes = S.notes.filter((n) => n.id !== b.dataset.del); saveState(); renderRecords(); });

    $('#rec-export').onclick = exportRecords;
    $('#rec-import').onclick = () => $('#import-file').click();
    $('#rec-clear').onclick = () => confirmModal('清空学习记录？', '将删除所有自评、收藏、笔记和最近学习，且无法恢复。', () => {
      Object.assign(S, defaultState()); saveState(); renderRecords(); toast('已清空');
    }, '确认清空');
  }
  function exportRecords() {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'foxlab-学习记录.json'; a.click();
  }
  function importRecords(file) {
    const reader = new FileReader();
    reader.onload = () => { try { Object.assign(S, defaultState(), JSON.parse(reader.result)); saveState(); renderRecords(); toast('导入成功'); } catch (e) { toast('导入失败：文件格式不正确'); } };
    reader.readAsText(file);
  }

  // ---------- 初始化 ----------
  function init() {
    // 品牌 logo 小狐狸
    const logo = $('.brand .logo'); if (logo) logo.innerHTML = foxSVG('teaching');
    // 导航
    $$('.nav-item[data-view]').forEach((n) => n.onclick = () => switchView(n.dataset.view));
    // 聊天
    $('#chat-form').onsubmit = (e) => { e.preventDefault(); const ta = $('#chat-input'); const t = ta.value; ta.value = ''; ask(t); };
    $('#chat-input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#chat-form').requestSubmit(); } });
    $('#send').onclick = () => $('#chat-form').requestSubmit();
    $('#chat-reset').onclick = resetChat;
    $('#chat-note').onclick = saveNote;
    $$('#chat-quick .chip').forEach((c) => c.onclick = () => openChat(c.dataset.p));
    $('#note-modal').addEventListener('click', (e) => { if (e.target === $('#note-modal')) $('#note-modal').classList.add('hide'); });
    $('#note-save').onclick = confirmSaveNote;
    $('#note-cancel').onclick = () => $('#note-modal').classList.add('hide');
    $('#modal-mask').addEventListener('click', (e) => { if (e.target === $('#modal-mask')) closeModal(); });
    $('#modal-cancel').onclick = closeModal;
    $('#import-file').addEventListener('change', (e) => { if (e.target.files[0]) importRecords(e.target.files[0]); e.target.value = ''; });

    renderChat();
    switchView(S.lastView || 'home');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
