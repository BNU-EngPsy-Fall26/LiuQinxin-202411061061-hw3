// ============================================================================
// 工程心理学 AI 助教可用性测试 — 流程 / 状态 / 评分 / 提交逻辑
// 依赖：usability-test/supabase-config.js（window.USABILITY_CONFIG）
// 数据提交：通过 Supabase 官方 REST API（POST /rest/v1/usability_submissions），
//           与官方 JS 客户端底层调用同一接口，省去外部 CDN 依赖。
// ============================================================================
(function () {
  'use strict';

  var STORAGE_KEY = 'engpsy-usability-v1';

  // ---------- 量表题目 ----------
  var SUS_QUESTIONS = [
    '我愿意经常使用这个系统。',
    '我觉得这个系统不必要地复杂。',
    '我觉得这个系统容易使用。',
    '我认为我需要技术人员的支持才能使用这个系统。',
    '我觉得这个系统的各项功能衔接得很好。',
    '我觉得这个系统存在太多不一致的地方。',
    '我认为大多数人都能很快学会使用这个系统。',
    '我觉得这个系统使用起来很麻烦。',
    '使用这个系统时，我感到很有信心。',
    '在使用这个系统之前，我需要学习很多东西。'
  ];

  var TRUST_QUESTIONS = [
    '我认为这个 AI 助教提供的知识内容是可靠的。',
    '我认为这个 AI 助教能够准确理解我的问题。',
    '当我对某个知识点理解错误时，我相信它能够给出有效的纠正。',
    '我认为它提供的课件出处能够帮助我核实答案。',
    '我愿意在今后的工程心理学学习中继续使用这个 AI 助教。'
  ];

  var FEEDBACK_QUESTIONS = [
    '在刚才的三个任务中，你觉得哪个任务完成起来最困难？为什么？',
    '使用过程中，你有没有遇到让你困惑、不方便或不满意的地方？请具体描述。',
    '你认为这个 AI 助教最有帮助的功能是什么？',
    '你觉得它在哪些方面还需要改进？',
    '如果让你提出一条最重要的改进建议，你会提出什么？'
  ];

  var TASK_STATUS_LABEL = {
    completed: '独立完成',
    completed_with_difficulty: '遇到一些困难，但最终完成',
    not_completed: '未能完成'
  };

  // ---------- 状态 ----------
  var state = loadState();

  function defaultState() {
    var cfg = (window.USABILITY_CONFIG || {});
    return {
      participant_id: generateParticipantId(),
      test_version: cfg.TEST_VERSION || 'usability-v1',
      started_at: new Date().toISOString(),
      current_step: 1,
      tasks: {
        task1: { startTime: null, endTime: null, status: '', difficulty: null, issue: '' },
        task2: { startTime: null, endTime: null, status: '', difficulty: null, issue: '' },
        task3: { startTime: null, endTime: null, status: '', difficulty: null, issue: '' }
      },
      sus: Array(10).fill(null),
      trust: Array(5).fill(null),
      feedback: Array(5).fill(''),
      submission_id: null,
      submitted: false
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      var s = JSON.parse(raw);
      // 基本结构补全（防御旧数据缺字段）
      var d = defaultState();
      if (!s || typeof s !== 'object') return d;
      d.participant_id = s.participant_id || d.participant_id;
      d.test_version = s.test_version || d.test_version;
      d.started_at = s.started_at || d.started_at;
      d.current_step = s.current_step || 1;
      d.tasks = s.tasks || d.tasks;
      d.sus = s.sus || d.sus;
      d.trust = s.trust || d.trust;
      d.feedback = s.feedback || d.feedback;
      d.submission_id = s.submission_id || null;
      d.submitted = !!s.submitted;
      return d;
    } catch (e) {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // localStorage 不可用（隐私模式等）时静默降级：数据仍在内存，不影响本次填写
      console.warn('无法保存进度到 localStorage：', e);
    }
  }

  function generateParticipantId() {
    var n;
    try {
      var arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      n = arr[0] % 1000000;
    } catch (e) {
      n = Math.floor(Math.random() * 1000000);
    }
    return 'P-' + String(n).padStart(6, '0');
  }

  function generateUuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };

  // ---------- 渲染量表题目 ----------
  function renderScaleItems(container, questions, prefix, values, onChange) {
    container.innerHTML = '';
    questions.forEach(function (q, i) {
      var li = document.createElement('li');
      var qDiv = document.createElement('div');
      qDiv.className = 'scale-question';
      qDiv.innerHTML = '<span class="q-num">' + (i + 1) + '.</span>' + escapeHtml(q);
      li.appendChild(qDiv);

      var labels = document.createElement('div');
      labels.className = 'scale-labels';
      for (var v = 1; v <= 5; v++) {
        var lab = document.createElement('label');
        var input = document.createElement('input');
        input.type = 'radio';
        input.name = prefix + '_' + i;
        input.value = String(v);
        if (values[i] === v) input.checked = true;
        input.addEventListener('change', (function (idx, val) {
          return function () { onChange(idx, val); };
        })(i, v));
        var span = document.createElement('span');
        span.textContent = String(v);
        lab.appendChild(input);
        lab.appendChild(span);
        labels.appendChild(lab);
      }
      li.appendChild(labels);

      var anchors = document.createElement('div');
      anchors.className = 'scale-anchors';
      anchors.innerHTML = '<span>1 = 非常不同意</span><span>5 = 非常同意</span>';
      li.appendChild(anchors);

      container.appendChild(li);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- 步骤显示 ----------
  function showStep(n) {
    state.current_step = n;
    saveState();

    var panels = document.querySelectorAll('.step-panel');
    panels.forEach(function (p) {
      p.hidden = (p.getAttribute('data-step') !== String(n));
    });

    // 步骤指示
    document.querySelectorAll('.step').forEach(function (s) {
      var sn = Number(s.getAttribute('data-step'));
      s.classList.toggle('on', sn === n);
      s.classList.toggle('done', sn < n);
    });

    // 进度条
    var bar = $('progressBar');
    bar.style.width = ((n - 1) / 5 * 100) + '%';

    // 按钮
    $('prevBtn').hidden = (n === 1);
    $('nextBtn').hidden = (n === 6);

    // 第六步：渲染汇总
    if (n === 6) renderSummary();

    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // ---------- 任务计时 ----------
  var tickers = {};
  function startTask(key) {
    state.tasks[key].startTime = Date.now();
    state.tasks[key].endTime = null;
    saveState();
    var n = key.replace('task', '');
    var hint = $('timerHint' + n);
    var btn = $('startTask' + n);
    btn.disabled = true;
    btn.textContent = '任务进行中…';
    hint.classList.add('running');
    clearInterval(tickers[key]);
    tickers[key] = setInterval(function () {
      var sec = Math.round((Date.now() - state.tasks[key].startTime) / 1000);
      hint.textContent = '任务进行中，已用时 ' + sec + ' 秒';
    }, 1000);
    $('taskForm' + n).hidden = false;
  }

  function finishTask(key) {
    var t = state.tasks[key];
    if (t.startTime != null) {
      t.endTime = Date.now();
    }
    clearInterval(tickers[key]);
    saveState();
  }

  function taskDuration(key) {
    var t = state.tasks[key];
    if (t.startTime != null && t.endTime != null) {
      return Math.max(0, Math.round((t.endTime - t.startTime) / 1000));
    }
    return null;
  }

  // ---------- 校验 ----------
  function validateStep(n) {
    if (n === 1) {
      if (!$('consent').checked) {
        alert('请先勾选「我已阅读测试说明，并同意参与本次匿名测试」。');
        return false;
      }
      return true;
    }
    if (n === 2 || n === 3 || n === 4) {
      var key = 'task' + (n - 1);
      var t = state.tasks[key];
      if (!t.status) {
        alert('请先完成当前任务，选择「任务完成情况」。');
        return false;
      }
      if (t.difficulty == null) {
        alert('请为当前任务选择一个难度评分（1–5）。');
        return false;
      }
      return true;
    }
    if (n === 5) {
      if (state.sus.some(function (x) { return x == null; })) {
        alert('请完成系统可用性评价（SUS）的全部 10 道题。');
        return false;
      }
      if (state.trust.some(function (x) { return x == null; })) {
        alert('请完成信任评价的全部 5 道题。');
        return false;
      }
      return true;
    }
    return true;
  }

  // ---------- 评分计算 ----------
  function computeSUS() {
    var sum = 0;
    for (var i = 0; i < 10; i++) {
      var v = state.sus[i];
      sum += (i % 2 === 0) ? (v - 1) : (5 - v); // 奇数题 v-1，偶数题 5-v
    }
    return Math.round(sum * 2.5 * 100) / 100; // 0–100，保留两位
  }

  function computeTrustMean() {
    var sum = 0;
    for (var i = 0; i < 5; i++) sum += state.trust[i];
    return Math.round(sum / 5 * 100) / 100; // 1–5，保留两位
  }

  // ---------- 汇总 ----------
  function renderSummary() {
    $('sumParticipant').textContent = state.participant_id;
    var done = 0;
    ['task1', 'task2', 'task3'].forEach(function (k) {
      if (state.tasks[k].status) done++;
    });
    $('sumTasks').textContent = done + ' / 3';
    var susDone = state.sus.filter(function (x) { return x != null; }).length;
    var trustDone = state.trust.filter(function (x) { return x != null; }).length;
    $('sumSurvey').textContent = 'SUS ' + susDone + '/10 · 信任 ' + trustDone + '/5';
  }

  // ---------- 组织提交数据 ----------
  function buildRecord() {
    return {
      participant_id: state.participant_id,
      test_version: state.test_version,
      started_at: state.started_at,
      completed_at: new Date().toISOString(),
      task1_status: state.tasks.task1.status || null,
      task1_difficulty: state.tasks.task1.difficulty,
      task1_duration_seconds: taskDuration('task1'),
      task1_issue: state.tasks.task1.issue || null,
      task2_status: state.tasks.task2.status || null,
      task2_difficulty: state.tasks.task2.difficulty,
      task2_duration_seconds: taskDuration('task2'),
      task2_issue: state.tasks.task2.issue || null,
      task3_status: state.tasks.task3.status || null,
      task3_difficulty: state.tasks.task3.difficulty,
      task3_duration_seconds: taskDuration('task3'),
      task3_issue: state.tasks.task3.issue || null,
      sus_answers: state.sus,
      sus_total: computeSUS(),
      trust_answers: state.trust,
      trust_mean: computeTrustMean(),
      feedback: {
        q1: state.feedback[0] || '',
        q2: state.feedback[1] || '',
        q3: state.feedback[2] || '',
        q4: state.feedback[3] || '',
        q5: state.feedback[4] || ''
      },
      submission_id: state.submission_id
    };
  }

  // ---------- Supabase 提交（REST API） ----------
  function setStatus(kind, html) {
    var el = $('submitStatus');
    el.hidden = false;
    el.className = 'submit-status ' + kind;
    el.innerHTML = html;
  }

  function checkConfig() {
    var cfg = window.USABILITY_CONFIG || {};
    if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.indexOf('YOUR_') === 0) return false;
    if (!cfg.SUPABASE_PUBLISHABLE_KEY || cfg.SUPABASE_PUBLISHABLE_KEY.indexOf('YOUR_') === 0) return false;
    return true;
  }

  async function submit() {
    if (!checkConfig()) {
      setStatus('error', 'Supabase 尚未配置：请在 <code>usability-test/supabase-config.js</code> 中填写 Project URL 与 Publishable Key。当前数据未上传，可先「下载 JSON 备用」。');
      return;
    }

    if (!state.submission_id) {
      state.submission_id = generateUuid();
      saveState();
    }

    var record = buildRecord();
    var cfg = window.USABILITY_CONFIG;
    var url = cfg.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/usability_submissions';

    var btn = $('submitBtn');
    btn.disabled = true;
    setStatus('loading', '正在提交数据，请稍候…');

    try {
      var res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': cfg.SUPABASE_PUBLISHABLE_KEY,
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify(record)
      });

      if (res.ok) {
        state.submitted = true;
        saveState();
        btn.textContent = '已提交';
        btn.disabled = true;
        setStatus('success',
          '<strong>测试数据已成功提交，感谢你的参与！</strong><br>参与者编号：' + escapeHtml(state.participant_id) +
          '　·　SUS 得分：' + record.sus_total + '　·　信任均分：' + record.trust_mean);
      } else if (res.status === 409) {
        // 唯一约束冲突：可能此前已提交成功（participant_id 或 submission_id 重复）
        setStatus('conflict',
          '提交记录可能已存在（参与者编号或提交标识重复）。请检查此前是否已提交成功；不要重复提交。' +
          '如确认此前未成功，可「下载 JSON 备用」交给测试组织者。');
      } else {
        var detail = '';
        try { detail = (await res.text()).slice(0, 300); } catch (e) {}
        setStatus('error',
          '数据提交失败（HTTP ' + res.status + '）。本次数据<b>未</b>保存到服务器，请点击「重新提交」或「下载 JSON 备用」。' +
          (detail ? '<br><small>' + escapeHtml(detail) + '</small>' : ''));
      }
    } catch (err) {
      setStatus('error',
        '网络请求失败：' + escapeHtml(err.message || String(err)) +
        '。<br>本次数据<b>未</b>确认保存，请点击「重新提交」或「下载 JSON 备用」。');
    } finally {
      if (!state.submitted) {
        btn.disabled = false;
        btn.textContent = '重新提交';
      }
    }
  }

  // ---------- JSON 下载 ----------
  function downloadJSON() {
    var record = buildRecord();
    if (!record.submission_id) {
      record.submission_id = state.submission_id = state.submission_id || generateUuid();
      saveState();
    }
    var blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = state.participant_id + '-usability.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ---------- 事件绑定 ----------
  function bind() {
    // 量表题目渲染
    renderScaleItems($('susItems'), SUS_QUESTIONS, 'sus', state.sus, function (i, v) {
      state.sus[i] = v; saveState();
    });
    renderScaleItems($('trustItems'), TRUST_QUESTIONS, 'trust', state.trust, function (i, v) {
      state.trust[i] = v; saveState();
    });

    // 任务操作
    [1, 2, 3].forEach(function (n) {
      var key = 'task' + n;
      $('openAssistant' + n).addEventListener('click', function () {
        var cfg = window.USABILITY_CONFIG || {};
        var url = cfg.AI_ASSISTANT_URL || './index.html';
        window.open(url, '_blank', 'noopener');
      });
      $('startTask' + n).addEventListener('click', function () { startTask(key); });

      // 任务表单回填 + 事件
      var t = state.tasks[key];
      var sel = $('task' + n + '_status');
      if (t.status) sel.value = t.status;
      sel.addEventListener('change', function () { state.tasks[key].status = sel.value; saveState(); });
      document.querySelectorAll('input[name="task' + n + '_difficulty"]').forEach(function (r) {
        if (t.difficulty != null && r.value === String(t.difficulty)) r.checked = true;
        r.addEventListener('change', function () {
          state.tasks[key].difficulty = Number(r.value); saveState();
        });
      });
      var ta = $('task' + n + '_issue');
      ta.value = t.issue || '';
      ta.addEventListener('input', function () { state.tasks[key].issue = ta.value; saveState(); });

      // 恢复任务状态：已完成则显示表单供查看；进行中则恢复计时
      if (t.status || t.startTime != null) {
        $('taskForm' + n).hidden = false;
      }
      if (t.startTime != null && t.endTime == null) {
        var _btn = $('startTask' + n);
        _btn.disabled = true;
        _btn.textContent = '任务进行中…';
        var _hint = $('timerHint' + n);
        _hint.classList.add('running');
        clearInterval(tickers[key]);
        tickers[key] = setInterval(function () {
          var sec = Math.round((Date.now() - t.startTime) / 1000);
          _hint.textContent = '任务进行中，已用时 ' + sec + ' 秒';
        }, 1000);
      }
    });

    // 反馈
    for (var f = 0; f < 5; f++) {
      var fb = $('fb' + (f + 1));
      fb.value = state.feedback[f] || '';
      (function (idx) {
        fb.addEventListener('input', function () { state.feedback[idx] = fb.value; saveState(); });
      })(f);
    }

    // 导航
    $('prevBtn').addEventListener('click', function () {
      if (state.current_step > 1) showStep(state.current_step - 1);
    });
    $('nextBtn').addEventListener('click', function () {
      var n = state.current_step;
      if (!validateStep(n)) return;
      // 任务步骤：完成时记录结束时间
      if (n >= 2 && n <= 4) finishTask('task' + (n - 1));
      if (n < 6) showStep(n + 1);
    });

    // 提交 / 下载
    $('submitBtn').addEventListener('click', submit);
    $('downloadBtn').addEventListener('click', downloadJSON);
  }

  // ---------- 启动 ----------
  bind();
  showStep(state.current_step);
})();
