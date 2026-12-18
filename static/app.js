(() => {
  'use strict';

  const API_BASE = (window.AICE_API_BASE || `${location.origin}/api`).replace(/\/$/, '');
  const EMBEDDED = false;
  let parentRecords = null, cloudRequired = false;
  if (EMBEDDED) {
    try { parentRecords = window.parent.RailnoteAice?.records || null; cloudRequired = window.parent.RailnoteAice?.cloudRequired === true || window.parent.RAILNOTE_CONFIG?.mode === 'firebase'; }
    catch { cloudRequired = true; }
  }
  const CLOUD_RECORDS = cloudRequired || !!parentRecords;
  document.body.classList.toggle('aice-embedded', EMBEDDED);
  document.body.classList.toggle('aice-cloud-records', CLOUD_RECORDS);
  const TOKEN_KEY = 'railnote.aice.starter.connection.token.v1';
  const recordScope = parentRecords?.scope ? String(parentRecords.scope) : '';
  const DRAFT_KEY = CLOUD_RECORDS ? `railnote.aice.starter.unsaved.v2:${encodeURIComponent(recordScope)}` : 'railnote.aice.starter.unsaved.v1';
  const CONFLICT_KEY = `${DRAFT_KEY}:conflicts`;
  const LEGACY_OFFER_KEY = `railnote.aice.starter.legacy-offer.v1:${encodeURIComponent(recordScope)}`;
  const LAYOUT_KEY = 'railnote.aice.starter.layout.v1';
  const OUTPUT_POPUP_KEY = 'railnote.aice.starter.output-popup.v1';
  const REFERENCE_SIZE_KEY = 'railnote.aice.starter.reference-size.v1';
  const $ = id => document.getElementById(id);
  // Practice targets, not official question limits. Classification uses the catalog's main category.
  const QUESTION_MINUTES = Object.freeze({ load_merge: 4, visualization: 5, cleaning: 3, missing: 4, features: 5, encoding: 5, split_scale: 6, machine_learning: 7, deep_learning: 12, training: 7, evaluation: 5, unsupervised: 7 });
  const OPEN_BOOK_DOCS = [
    ['NumPy', '1.23 문서', 'https://numpy.org/doc/1.23/'],
    ['pandas', '1.5.3 문서', 'https://pandas.pydata.org/pandas-docs/version/1.5/'],
    ['Matplotlib', '3.7.0 문서', 'https://matplotlib.org/3.7.0/'],
    ['seaborn', '0.12 계열 문서', 'https://seaborn.pydata.org/archive/0.12/'],
    ['scikit-learn', '1.7.2 문서', 'https://scikit-learn.org/1.7/'],
    ['TensorFlow', '2.13 계열 문서(2.13.1) · 시험 2.13.0', 'https://www.tensorflow.org/versions/r2.13/api_docs/python/tf'],
    ['XGBoost', '0.90 · Scikit-learn API', 'https://xgboost.readthedocs.io/en/release_0.90/python/python_api.html#module-xgboost.sklearn']
  ];
  let questionClock = null;
  function updateWorkspaceClock() {
    const now = new Date();
    $('workspaceClock').textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    $('workspaceClock').dateTime = now.toISOString();
  }
  function stopQuestionTimer() {
    if (questionClock) clearInterval(questionClock.interval);
    questionClock = null;
    $('questionTimer').classList.remove('timer-expired', 'timer-flash');
    $('timerValue').textContent = '--:--';
    $('timerLabel').textContent = '남은 시간';
    $('timerAnnouncement').textContent = '';
  }
  function flashTimerExpiry() {
    if (!questionClock?.expired || questionClock.notified || document.hidden || ui.view !== 'workspace') return;
    questionClock.notified = true;
    $('questionTimer').classList.add('timer-flash');
    $('timerAnnouncement').textContent = '문항 제한시간이 끝났습니다. 계속 풀거나 다음 문제로 이동할 수 있습니다.';
  }
  function tickQuestionTimer() {
    if (!questionClock) return;
    const seconds = Math.max(0, Math.ceil((questionClock.deadline - Date.now()) / 1000));
    $('timerValue').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    if (!seconds && !questionClock.expired) {
      questionClock.expired = true;
      clearInterval(questionClock.interval);
      $('questionTimer').classList.add('timer-expired');
      $('timerLabel').textContent = '시간 종료';
    }
    flashTimerExpiry();
  }
  function startQuestionTimer(q) {
    stopQuestionTimer();
    const category = q.category || ui.questions.get(q.id)?.category;
    const minutes = QUESTION_MINUTES[category] || 6;
    questionClock = { deadline: Date.now() + minutes * 60000, expired: false, notified: false, interval: null };
    const resetLabel = `${categoryLabel(category)} · 클릭하면 제한시간 ${minutes}분부터 다시 시작합니다.`;
    $('questionTimer').title = resetLabel;
    $('questionTimer').setAttribute('aria-label', resetLabel);
    tickQuestionTimer();
    questionClock.interval = setInterval(tickQuestionTimer, 250);
  }
  function showOpenBook() {
    $('openBookLinks').innerHTML = OPEN_BOOK_DOCS.map(([name, version, url]) => `<a href="${url}" target="_blank" rel="noopener noreferrer"><strong>${name} ↗</strong><span>${version}</span></a>`).join('');
    $('openBookDialog').showModal();
  }
  function resetQuestionTimer() {
    if (!ui.question || ui.view !== 'workspace') return;
    startQuestionTimer(ui.question);
    $('timerAnnouncement').textContent = `제한시간 ${$('timerValue').textContent}부터 다시 시작합니다.`;
  }
  const storage = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } },
    remove(key) { try { localStorage.removeItem(key); } catch { /* No storage access. */ } }
  };
  const DEFAULT_LAYOUT = { problemRatio: .42, editorRatio: .55 };
  let referenceSize = null;
  try {
    const saved = JSON.parse(storage.get(REFERENCE_SIZE_KEY) || 'null');
    if (Number.isFinite(saved?.width) && saved.width > 0 && Number.isFinite(saved?.height) && saved.height > 0) referenceSize = saved;
  } catch { /* Invalid popup preferences use the content's natural size. */ }
  const layout = { ...DEFAULT_LAYOUT };
  try {
    const saved = JSON.parse(storage.get(LAYOUT_KEY) || 'null');
    for (const key of Object.keys(layout)) if (Number.isFinite(saved?.[key]) && saved[key] > 0 && saved[key] < 1) layout[key] = saved[key];
  } catch { /* Invalid layout preferences do not affect saved answers. */ }
  let layoutFrame = 0, layoutDrag = null, fullscreenPending = false, ownsFullscreen = false;
  const ui = {
    token: storage.get(TOKEN_KEY) || '', catalog: null, answers: {}, session: null,
    question: null, questions: new Map(), detailCache: new Map(), outputs: new Map(),
    promptRevisions: new Map(), promptRevisionVersion: '',
    builderMode: 'practice', categoryCounts: new Map(), selectedRound: null, queueOrder: 'default',
    connected: false, busy: false, ready: false, view: 'connection', generation: 0, focusMode: false,
    saveTimer: null, savePromise: Promise.resolve(), revision: 0, savedRevision: 0,
    connectionPending: false, pendingParentView: null, toastTimer: null, activeJob: null,
    recordsReady: false, recordBaseline: null, recordUnsubscribe: null, recordRefreshPromise: null, cloudSynced: false, unsavedCodes: new Map(), savingCodes: new Map(),
    remotePending: false, runtimeSessionId: '', importingLegacy: false, replayCancelled: false, replaying: false, cloudConflictCount: 0
  };

  const clone = value => JSON.parse(JSON.stringify(value));
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const ANSWER_DEFAULTS = { code: '', note: '', status: 'unattempted', bookmark: false, hintUsed: false };
  const recordSnapshot = () => clone({ answers: ui.answers, session: ui.session });
  function records() {
    if (!parentRecords || !recordScope || typeof parentRecords.load !== 'function' || typeof parentRecords.save !== 'function') {
      throw Object.assign(new Error('계정 학습 기록에 연결하지 못했습니다. 레일노트를 새로고침한 뒤 다시 연결해 주세요.'), { records: true });
    }
    return parentRecords;
  }
  function updateSaveStatus(message) {
    if (message) { $('saveStatus').textContent = message; return; }
    if (apiMode() === 'exam') { $('saveStatus').textContent = gradedExam() ? saveLabel() : '코드 · 이 브라우저'; $('saveStatus').title = '새 시험은 빈 코드로 시작하며, 이어풀기는 이 PC의 실행 기록을 복원합니다.'; return; }
    if (ui.unsavedCodes.size) { $('saveStatus').textContent = '코드 미저장 · Ctrl+S'; return; }
    if (!CLOUD_RECORDS) return;
    $('saveStatus').textContent = ui.revision !== ui.savedRevision ? '계정 기록 저장 중…' : ui.remotePending ? '다른 기기 변경 있음' : ui.cloudSynced ? '클라우드 저장됨' : '기기 저장 · 동기화 대기';
    $('saveStatus').title = ui.remotePending ? '현재 편집은 유지합니다. 유형 선택이나 이어서 풀기에서 최신 기록을 불러옵니다.' : ui.cloudSynced ? '이 계정으로 로그인한 다른 PC에서도 이어서 풀 수 있습니다.' : '연결이 복구되면 이 브라우저에 보관한 변경을 전송합니다.';
  }
  function installRecordState(state) {
    ui.answers = clone(state?.answers || {});
    ui.session = state?.session?.ids?.length ? clone(state.session) : null;
    if (ui.session) {
      ui.session.ids = ui.session.ids.filter(id => ui.questions.has(id));
      ui.session.index = Math.max(0, Math.min(Number(ui.session.index) || 0, ui.session.ids.length - 1));
      ui.session.session_id ||= ui.session.id || makeId();
      if (!ui.session.ids.length) ui.session = null;
    }
    ui.recordBaseline = recordSnapshot();
    for (const [id, code] of ui.unsavedCodes) answerFor(id).code = code;
    ui.remotePending = false;
    $('remoteRecordsNotice').hidden = true;
  }
  async function updateRuntimeSession() {
    if (!ui.session) { ui.runtimeSessionId = ''; return; }
    if (!CLOUD_RECORDS) { ui.runtimeSessionId = ui.session.session_id; return; }
    const bytes = new TextEncoder().encode(`${recordScope}\u0000${ui.session.session_id}`);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    ui.runtimeSessionId = 'acct-' + [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join('');
  }
  function runtimeSessionId() {
    if (!ui.runtimeSessionId) throw new Error('연습 실행 환경을 준비하지 못했습니다. 이어서 풀기를 다시 선택해 주세요.');
    return ui.runtimeSessionId;
  }
  let preparedPractice = null;
  let practiceAction = null;
  function isMixedPractice() { return ui.session?.mode === 'practice'; }
  function knownPracticeQuestion() {
    return isMixedPractice() && !!preparedPractice && preparedPractice.session === ui.runtimeSessionId && preparedPractice.question === currentId();
  }
  function subscribeRecords() {
    if (!CLOUD_RECORDS || ui.recordUnsubscribe) return;
    ui.recordUnsubscribe = records().subscribe(event => {
      if (typeof event?.synced === 'boolean') ui.cloudSynced = event.synced;
      if (Number.isFinite(event?.conflictCount)) { ui.cloudConflictCount = event.conflictCount; renderRecordNotices(); }
      if (event?.type === 'state' && ui.recordsReady && !ui.recordRefreshPromise && event.state && !same(event.state, recordSnapshot())) {
        if (!ui.remotePending && ui.view === 'workspace') toast('다른 기기의 학습 기록이 바뀌었습니다. 현재 편집은 유지하며, 유형 선택이나 이어서 풀기에서 반영합니다.');
        ui.remotePending = true; $('remoteRecordsNotice').hidden = false;
      }
      if (event?.type === 'status' && event.message) $('saveStatus').title = event.message;
      updateSaveStatus();
    }) || (() => {});
  }
  function draftChanges() {
    const baseline = ui.recordBaseline || { answers: {}, session: null }, answers = {};
    for (const [id, answer] of Object.entries(ui.answers)) {
      const changes = {};
      for (const [field, fallback] of Object.entries(ANSWER_DEFAULTS)) {
        const before = baseline.answers?.[id]?.[field] ?? fallback, value = answer[field] ?? fallback;
        if (!same(before, value)) changes[field] = { before, value };
      }
      if (Object.keys(changes).length) answers[id] = changes;
    }
    return { version: 2, scope: recordScope, answers, ...(!same(baseline.session, ui.session) ? { session: { before: baseline.session, value: clone(ui.session) } } : {}) };
  }
  function restoreCloudDraft() {
    let changed = false;
    try {
      const draft = JSON.parse(storage.get(DRAFT_KEY) || 'null');
      if (!draft || draft.version !== 2 || draft.scope !== recordScope) return false;
      storage.remove(CONFLICT_KEY);
      for (const [id, changes] of Object.entries(draft.answers || {})) {
        if (!ui.questions.has(id)) continue;
        for (const [field, change] of Object.entries(changes || {})) {
          if (!(field in ANSWER_DEFAULTS) || !change || !('value' in change)) continue;
          const current = ui.answers[id]?.[field] ?? ANSWER_DEFAULTS[field];
          if (same(current, change.value)) continue;
          if (same(current, change.before)) { answerFor(id)[field] = change.value; if (field === 'code') ui.unsavedCodes.set(id, change.value); changed = true; }
          // A changed account value supersedes the stale browser draft.
        }
      }
      if (draft.session && !same(ui.session, draft.session.value)) {
        if (same(ui.session, draft.session.before) && draft.session.value?.ids?.every(id => ui.questions.has(id))) { ui.session = clone(draft.session.value); changed = true; }
        // Keep the latest account session when the browser draft conflicts.
      }
      if (!changed) storage.remove(DRAFT_KEY);
    } catch { /* A malformed crash backup cannot replace cloud records. */ }
    return changed;
  }
  function renderRecordNotices() {
    $('legacyImportCard').hidden = !CLOUD_RECORDS || !ui.recordsReady || !!storage.get(LEGACY_OFFER_KEY);
    storage.remove(CONFLICT_KEY);
    $('draftConflictCard').hidden = true;
    $('cloudConflictCard').hidden = !CLOUD_RECORDS || !ui.cloudConflictCount;
    $('remoteRecordsNotice').hidden = !ui.remotePending;
  }
  async function refreshAccountRecords() {
    if (!CLOUD_RECORDS) return;
    if (ui.recordRefreshPromise) return ui.recordRefreshPromise;
    captureEditor();
    const controls = ['codeEditor', 'clearCodeButton', 'questionNote', 'answerWrong', 'answerComplete', 'hintButton', 'functionGuideButton', 'referenceButton', 'previousCodeButton', 'bookmarkButton', 'runButton', 'replayPrevious', 'previousQuestion', 'nextQuestion', 'importLegacyRecords'].map(id => [$(id), $(id).disabled]);
    controls.forEach(([element]) => { element.disabled = true; });
    ui.recordRefreshPromise = (async () => {
      try {
        await flushSave();
        const state = await records().load();
        // The old editor must not be captured into the newly loaded account state.
        ui.question = null; ui.ready = false;
        installRecordState(state); await updateRuntimeSession();
        renderRecordNotices(); updateSaveStatus();
      } catch (error) { throw Object.assign(error, { records: true }); }
      finally {
        controls.forEach(([element, disabled]) => { element.disabled = disabled; });
        ui.recordRefreshPromise = null;
      }
    })();
    return ui.recordRefreshPromise;
  }
  async function importLegacyRecords() {
    if (!CLOUD_RECORDS || ui.importingLegacy || ui.recordRefreshPromise || !ui.recordsReady) return;
    ui.importingLegacy = true; $('importLegacyRecords').disabled = true;
    try {
      await flushSave();
      const old = await api('/state'); // Read only after this explicit account import action.
      const legacy = { answers: {}, session: null };
      for (const [id, answer] of Object.entries(old.answers || {})) {
        if (!ui.questions.has(id) || !answer || typeof answer !== 'object') continue;
        const value = { code: typeof answer.code === 'string' ? answer.code : '', note: typeof answer.note === 'string' ? answer.note : '', status: normalizeStatus(answer.status), bookmark: answer.bookmark === true, hintUsed: answer.hintUsed === true };
        if (Object.entries(ANSWER_DEFAULTS).some(([field, fallback]) => !same(value[field], fallback))) legacy.answers[id] = value;
      }
      if (Array.isArray(old.session?.ids) && old.session.ids.length) {
        const ids = [...new Set(old.session.ids.filter(id => ui.questions.has(id)))];
        if (ids.length) {
          const previousId = old.session.session_id || old.session.id;
          legacy.session = { ids, index: Math.max(0, Math.min(Number(old.session.index) || 0, ids.length - 1)), mode: ['practice', 'exam', 'review'].includes(old.session.mode) ? old.session.mode : 'practice', session_id: typeof previousId === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(previousId) ? previousId : makeId(), created_at: typeof old.session.created_at === 'string' && old.session.created_at.trim() && old.session.created_at.length <= 64 ? old.session.created_at : 'unknown' };
        }
      }
      if (!Object.keys(legacy.answers).length && !legacy.session) {
        storage.set(LEGACY_OFFER_KEY, 'empty'); renderRecordNotices(); toast('이 PC에 가져올 이전 학습 기록이 없습니다.'); return;
      }
      const result = await records().importLegacy(legacy);
      ui.cloudSynced = result?.synced === true;
      await refreshAccountRecords();
      storage.set(LEGACY_OFFER_KEY, 'imported'); renderRecordNotices(); renderBuilder();
      toast('이 PC의 이전 기록을 확인했습니다. 계정에 있던 기록을 우선하여 가져왔습니다.');
    } catch (error) { toast(`이전 기록을 가져오지 못했습니다. ${errorMessage(error)}`); }
    finally { ui.importingLegacy = false; $('importLegacyRecords').disabled = false; }
  }

  function errorMessage(error) {
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return '응답을 기다리다 시간이 초과되었습니다. 실행 환경이 켜져 있는지 확인해 주세요.';
    return error?.message || '요청을 처리하지 못했습니다.';
  }

  async function api(path, options = {}) {
    const { publicRequest = false, timeout = 15000, ...rest } = options;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const headers = { ...(rest.body ? { 'Content-Type': 'application/json' } : {}), ...rest.headers };
    if (!publicRequest && ui.token) headers['X-AICE-Token'] = ui.token;
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        ...rest, headers, signal: controller.signal, credentials: 'omit',
        targetAddressSpace: 'loopback', cache: 'no-store'
      });
      if (!response.ok) {
        let data;
        try { data = await response.json(); } catch { data = null; }
        const error = new Error(data?.error || data?.message || `요청을 처리하지 못했습니다. (${response.status})`);
        error.status = response.status;
        throw error;
      }
      return response.status === 204 ? {} : await response.json();
    } finally { clearTimeout(timer); }
  }

  const post = (path, body, options = {}) => api(path, { method: 'POST', body: JSON.stringify(body), ...options });
  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }
  function inlineMarkdown(text) {
    const codes = [];
    const withTokens = String(text).replace(/`([^`]+)`/g, (_, code) => `\u0000${codes.push(`<code>${escapeHTML(code)}</code>`) - 1}\u0000`);
    return escapeHTML(withTokens).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\u0000(\d+)\u0000/g, (_, index) => codes[Number(index)]);
  }
  function markdown(source) {
    const lines = String(source || '').replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let paragraph = [], list = [], listType = '', code = null;
    function flushParagraph() { if (paragraph.length) { blocks.push(`<p>${paragraph.map(inlineMarkdown).join('<br>')}</p>`); paragraph = []; } }
    function flushList() { if (list.length) { blocks.push(`<${listType}>${list.map(item => `<li>${inlineMarkdown(item)}</li>`).join('')}</${listType}>`); list = []; listType = ''; } }
    for (const line of lines) {
      if (/^\s*```/.test(line)) {
        flushParagraph(); flushList();
        if (code === null) code = []; else { blocks.push(`<pre>${escapeHTML(code.join('\n'))}</pre>`); code = null; }
        continue;
      }
      if (code !== null) { code.push(line); continue; }
      if (!line.trim()) { flushParagraph(); flushList(); continue; }
      const heading = line.match(/^\s*#{1,6}\s*(.+)$/);
      const bullet = line.match(/^\s*(?:[-*+]\s+|\d+[.)]\s+)(.+)$/);
      if (heading) { flushParagraph(); flushList(); blocks.push(`<h3>${inlineMarkdown(heading[1])}</h3>`); }
      else if (bullet) {
        flushParagraph();
        const kind = /^\s*\d/.test(line) ? 'ol' : 'ul';
        if (listType && listType !== kind) flushList();
        listType = kind; list.push(bullet[1]);
      } else if (/^\s*>/.test(line)) { flushParagraph(); flushList(); blocks.push(`<blockquote>${inlineMarkdown(line.replace(/^\s*>\s?/, ''))}</blockquote>`); }
      else { flushList(); paragraph.push(line); }
    }
    flushParagraph(); flushList();
    if (code !== null) blocks.push(`<pre>${escapeHTML(code.join('\n'))}</pre>`);
    return blocks.join('');
  }

  function toast(message) {
    clearTimeout(ui.toastTimer);
    $('toast').textContent = message; $('toast').hidden = false;
    ui.toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
  }
  function setNotice(message, isError = false) {
    $('connectionNotice').textContent = message;
    $('connectionNotice').classList.toggle('error', isError);
  }
  function setConnected(connected) {
    ui.connected = connected;
    $('connectionButton').classList.toggle('connected', connected);
    $('connectionLabel').textContent = connected ? '이 PC와 연결됨' : '실행 환경 연결';
  }
  function showView(view, {openSidebar = false} = {}) {
    if (ui.connected && ui.catalog && !ui.catalog.questions.length && view !== 'connection') {
      $('emptyCatalog').hidden = false; $('connectionView').hidden = true; return;
    }
    $('emptyCatalog').hidden = true;
    if (view !== 'workspace') {
      stopQuestionTimer();
      closeReferenceCode();
      if ($('runResultDialog').open) $('runResultDialog').close();
    }
    ui.view = view;
    if (view !== 'workspace' && ui.focusMode) exitFocusMode();
    $('connectionView').hidden = view !== 'connection';
    $('builderView').hidden = view !== 'builder';
    $('workspaceView').hidden = view !== 'workspace';
    if (view === 'workspace') updateWorkspaceControls();
    if (EMBEDDED) {
      const target = document.querySelector(view === 'workspace' ? '.workspace-actions' : view === 'builder' ? '.builder-hero' : '.connection-intro');
      target.append($('headerActions'));
    }
    document.documentElement.scrollTop = 0;
    document.querySelector('main').scrollTop = 0;
    notifyParent({ type: 'railnote-aice:view', view, sessionMode: ui.session?.mode, openSidebar, inlinePracticeReturn: view === 'workspace' });
    scheduleLayout();
  }

  let toolbarCollapsed = false;
  let focusQueueState = null;
  const narrowQueue = matchMedia('(max-width:980px)');
  function updateQueueButton() {
    const grid = $('workspaceGrid');
    const open = narrowQueue.matches ? grid.classList.contains('queue-open') : !grid.classList.contains('queue-hidden');
    const button = $('toggleQueue');
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? '문제 목록 접기' : '문제 목록 열기');
    return open;
  }
  function updateWorkspaceControls() {
    updateQueueButton();
    $('workspaceToolbar').hidden = toolbarCollapsed;
    const toggle = $('toggleWorkspaceToolbar');
    toggle.hidden = ui.focusMode;
    toggle.setAttribute('aria-expanded', String(!toolbarCollapsed));
    toggle.title = toolbarCollapsed ? '도구 모음 펼치기' : '도구 모음 접기';
    toggle.setAttribute('aria-label', toggle.title);
    const stop = $('stopButton');
    if (!toolbarCollapsed && !ui.focusMode) $('replayPrevious').before(stop);
    else $('exitFocusButton').after(stop);
  }

  function setFocusMode(active) {
    const nextFocus = active === true && ui.view === 'workspace';
    const grid = $('workspaceGrid');
    if (nextFocus && !ui.focusMode) {
      focusQueueState = {hidden: grid.classList.contains('queue-hidden'), open: grid.classList.contains('queue-open')};
      grid.classList.add('queue-hidden');
      grid.classList.remove('queue-open');
    } else if (!nextFocus && ui.focusMode && focusQueueState) {
      grid.classList.toggle('queue-hidden', focusQueueState.hidden);
      grid.classList.toggle('queue-open', focusQueueState.open);
      focusQueueState = null;
    }
    ui.focusMode = nextFocus;
    document.body.classList.toggle('aice-focus-mode', ui.focusMode);
    if (ui.view === 'workspace') updateWorkspaceControls();
    scheduleLayout();
  }
  function exitFocusMode() {
    setFocusMode(false);
    if (EMBEDDED) {
      try { if (typeof window.parent.RailnoteAice?.exitFocus === 'function') { window.parent.RailnoteAice.exitFocus(); return; } } catch { /* Older embedding shells use the message protocol. */ }
      notifyParent({ type: 'railnote-aice:focus-exit' });
    } else {
      navigator.keyboard?.unlock?.();
      if (ownsFullscreen && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  }
  async function toggleFocusMode() {
    if (ui.view !== 'workspace') { toast('문제를 연 뒤 F11을 누르면 문제·코드·결과만 볼 수 있습니다.'); return; }
    if (EMBEDDED) {
      // A direct same-origin call retains the keyboard event's user activation.
      try { if (typeof window.parent.RailnoteAice?.toggleFocus === 'function') { window.parent.RailnoteAice.toggleFocus(); return; } } catch { /* Keep the compatible focus layout if the parent is unavailable. */ }
      notifyParent({ type: 'railnote-aice:focus-toggle' });
      return;
    }
    if (fullscreenPending) return;
    if (ui.focusMode) { exitFocusMode(); return; }
    setFocusMode(true);
    const keyboard = navigator.keyboard;
    if (!document.documentElement.requestFullscreen || !keyboard?.lock) return;
    fullscreenPending = true;
    ownsFullscreen = true;
    try {
      await document.documentElement.requestFullscreen({navigationUI:'hide'});
      if (ui.focusMode) await keyboard.lock(['Escape']);
      if (!ui.focusMode) exitFocusMode();
    } catch {
      const exitNative = ownsFullscreen && document.fullscreenElement;
      ownsFullscreen = false;
      keyboard.unlock?.();
      if (exitNative) await document.exitFullscreen().catch(() => {});
    } finally {
      fullscreenPending = false;
      if (!document.fullscreenElement) ownsFullscreen = false;
    }
  }

  function dismissWorkspaceOverlay(repeat = false) {
    const dialogs = document.querySelectorAll('dialog[open]');
    const dialog = document.activeElement?.closest('dialog[open]') || dialogs[dialogs.length - 1];
    if (dialog) {
      if (!repeat) {
        if (dialog.requestClose) dialog.requestClose();
        else dialog.close();
      }
      return true;
    }
    if (ui.view !== 'workspace') return false;
    const openPanel = ['previousCodePanel'].find(id => !$(id).hidden);
    if (!openPanel) return false;
    if (!repeat) {
      const restoreFocus = $(openPanel).contains(document.activeElement);
      toggleCodePanel(openPanel);
      if (restoreFocus) $('previousCodeButton').focus({preventScroll:true});
    }
    return true;
  }

  function handleFocusKey(event) {
    if (event.key === 'Escape' && dismissWorkspaceOverlay(event.repeat)) {
      event.preventDefault(); event.stopImmediatePropagation();
    } else if (event.key === 'F11') {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!event.repeat) void toggleFocusMode();
    } else if (event.key === 'Escape' && ui.focusMode) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!event.repeat) exitFocusMode();
    }
  }

  function bindPaneZoom() {
    for (const pane of ['code', 'output']) {
      const groups = document.querySelectorAll(`[data-zoom-pane="${pane}"]`);
      const key = `railnote-aice-${pane}-zoom-v1`;
      const minimum = 60, maximum = 160;
      let percent;
      function setZoom(value) {
        percent = Math.min(maximum, Math.max(minimum, value));
        document.body.style.setProperty(`--${pane}-zoom`, String(percent / 100));
        for (const group of groups) {
          const buttons = group.querySelectorAll('button');
          buttons[0].disabled = percent === minimum;
          buttons[1].textContent = `${percent}%`;
          buttons[2].disabled = percent === maximum;
        }
        if (pane === 'code') updateCodeLineNumbers();
      }
      function restoreZoom() {
        const saved = Number(storage.get(key));
        setZoom(Number.isInteger(saved) && saved >= minimum && saved <= maximum ? saved : 100);
      }
      for (const group of groups) {
        group.addEventListener('click', event => {
          const action = event.target.closest('button[data-zoom]')?.dataset.zoom;
          if (!action) return;
          setZoom(action === 'reset' ? 100 : percent + Number(action));
          storage.set(key, String(percent));
        });
      }
      window.addEventListener('storage', event => {
        if (event.key === key || event.key === null) restoreZoom();
      });
      restoreZoom();
    }
  }

  function layoutMetrics() {
    const grid = $('workspaceGrid'), panel = $('codingPanel');
    const sidebar = $('questionSidebar');
    const sidebarStyle = getComputedStyle(sidebar);
    const queueWidth = sidebarStyle.display !== 'none' && sidebarStyle.position !== 'absolute' ? sidebar.getBoundingClientRect().width : 0;
    const width = Math.max(0, grid.clientWidth - queueWidth - $('problemCodeSplitter').getBoundingClientRect().width);
    const fixedHeight = ['.editor-heading', '.editor-footer', '.output-heading'].reduce((sum, selector) => sum + panel.querySelector(selector).getBoundingClientRect().height, 0) + $('editorOutputSplitter').getBoundingClientRect().height;
    const height = Math.max(0, panel.clientHeight - fixedHeight);
    return {
      width, height,
      minWidth: Math.min(260, width * .45), maxWidth: width - Math.min(320, width * .45),
      minHeight: Math.min(100, height / 2), maxHeight: height - Math.min(100, height / 2),
      stacked: matchMedia('(max-width:720px)').matches
    };
  }
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  function setLayoutSize(element, property, value) {
    const next = `${Math.round(value)}px`;
    if (element.style.getPropertyValue(property) !== next) element.style.setProperty(property, next);
  }
  function updateSeparator(handle, value, available, min, max, label) {
    if (!available) return;
    handle.setAttribute('aria-valuemin', String(Math.round(min / available * 100)));
    handle.setAttribute('aria-valuemax', String(Math.round(max / available * 100)));
    handle.setAttribute('aria-valuenow', String(Math.round(value / available * 100)));
    handle.setAttribute('aria-valuetext', `${label} ${Math.round(value)}픽셀`);
  }
  function applyLayout() {
    layoutFrame = 0;
    if (ui.view !== 'workspace' || !$('workspaceGrid').clientWidth) return;
    let metrics = layoutMetrics();
    if (!metrics.stacked && metrics.width > 0) {
      const width = clamp(metrics.width * layout.problemRatio, metrics.minWidth, metrics.maxWidth);
      setLayoutSize($('workspaceGrid'), '--problem-width', width);
      updateSeparator($('problemCodeSplitter'), width, metrics.width, metrics.minWidth, metrics.maxWidth, '문제 너비');
    }
    // Width can change the number of lines in the editor toolbar.
    metrics = layoutMetrics();
    if (metrics.height > 0) {
      const height = clamp(metrics.height * layout.editorRatio, metrics.minHeight, metrics.maxHeight);
      setLayoutSize($('codingPanel'), '--editor-height', height);
      updateSeparator($('editorOutputSplitter'), height, metrics.height, metrics.minHeight, metrics.maxHeight, '코드 높이');
    }
  }
  function scheduleLayout() {
    if (!layoutFrame) layoutFrame = requestAnimationFrame(applyLayout);
  }
  function resizeLayout(axis, pixels) {
    const metrics = layoutMetrics();
    if (axis === 'columns') {
      if (metrics.stacked || !metrics.width) return;
      layout.problemRatio = clamp(pixels, metrics.minWidth, metrics.maxWidth) / metrics.width;
    } else {
      if (!metrics.height) return;
      layout.editorRatio = clamp(pixels, metrics.minHeight, metrics.maxHeight) / metrics.height;
    }
    applyLayout();
  }
  function saveLayout() { storage.set(LAYOUT_KEY, JSON.stringify(layout)); }
  function resetLayout(axis) {
    const key = axis === 'columns' ? 'problemRatio' : 'editorRatio';
    layout[key] = DEFAULT_LAYOUT[key]; applyLayout(); saveLayout();
  }
  function finishLayoutDrag(event) {
    if (!layoutDrag || (event && event.pointerId !== layoutDrag.pointerId)) return;
    const drag = layoutDrag;
    layoutDrag = null;
    drag.handle.classList.remove('dragging');
    document.body.classList.remove('is-resizing', 'resizing-columns', 'resizing-rows');
    if (drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
    saveLayout();
  }
  function bindLayout() {
    for (const [id, axis] of [['problemCodeSplitter', 'columns'], ['editorOutputSplitter', 'rows']]) {
      const handle = $(id);
      handle.addEventListener('pointerdown', event => {
        if (ui.view !== 'workspace' || event.isPrimary === false || event.button !== 0 || (axis === 'columns' && layoutMetrics().stacked)) return;
        event.preventDefault();
        finishLayoutDrag();
        applyLayout();
        handle.focus({ preventScroll: true });
        layoutDrag = { handle, axis, pointerId: event.pointerId, start: axis === 'columns' ? event.clientX : event.clientY, size: $(axis === 'columns' ? 'problemPanel' : 'codePane').getBoundingClientRect()[axis === 'columns' ? 'width' : 'height'] };
        handle.setPointerCapture(event.pointerId);
        handle.classList.add('dragging');
        document.body.classList.add('is-resizing', `resizing-${axis}`);
      });
      handle.addEventListener('pointermove', event => {
        if (!layoutDrag || layoutDrag.handle !== handle || layoutDrag.pointerId !== event.pointerId) return;
        event.preventDefault();
        const coordinate = axis === 'columns' ? event.clientX : event.clientY;
        resizeLayout(axis, layoutDrag.size + coordinate - layoutDrag.start);
      });
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(name, finishLayoutDrag);
      handle.addEventListener('dblclick', () => resetLayout(axis));
      handle.addEventListener('keydown', event => {
        if (event.key === 'Home') { event.preventDefault(); resetLayout(axis); return; }
        const negative = axis === 'columns' ? 'ArrowLeft' : 'ArrowUp';
        const positive = axis === 'columns' ? 'ArrowRight' : 'ArrowDown';
        if (event.key !== negative && event.key !== positive) return;
        event.preventDefault();
        const size = $(axis === 'columns' ? 'problemPanel' : 'codePane').getBoundingClientRect()[axis === 'columns' ? 'width' : 'height'];
        resizeLayout(axis, size + (event.key === positive ? 1 : -1) * (event.shiftKey ? 64 : 24));
        saveLayout();
      });
    }
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(scheduleLayout);
      for (const element of [$('workspaceGrid'), $('codingPanel'), $('questionSidebar'), ...$('codingPanel').querySelectorAll('.editor-heading, .editor-footer, .output-heading')]) observer.observe(element);
    }
    window.addEventListener('resize', scheduleLayout);
    window.addEventListener('blur', () => finishLayoutDrag());
  }
  function isUnavailableDuringJob() {
    if (ui.recordRefreshPromise) { toast('계정 학습 기록을 불러오는 중입니다. 잠시 기다려 주세요.'); return true; }
    if (!ui.busy) return false;
    toast('실행 중입니다. 완료를 기다리거나 중지를 누른 뒤 이동해 주세요.');
    return true;
  }
  function setRuntime(message, kind = '') {
    $('runtimeStatus').textContent = message;
    $('runtimeStatus').className = `runtime-status ${kind}`;
  }

  async function localAccessPermission() {
    if (!navigator.permissions?.query) return 'unknown';
    // Browser versions expose different names; unsupported names must not block pairing.
    for (const name of ['loopback-network', 'local-network-access', 'local-network']) {
      try { return (await navigator.permissions.query({ name })).state; } catch { /* Try the next supported name. */ }
    }
    return 'unknown';
  }
  async function showConnectionFailure(error) {
    if (error?.records) {
      $('retryCloudRecords').hidden = false;
      setNotice(`계정 학습 기록을 불러오지 못했습니다. ${errorMessage(error)}`, true);
      updateSaveStatus('계정 기록 연결 확인');
      return;
    }
    const permission = await localAccessPermission();
    $('connectionHelp').open = true;
    $('permissionStatus').hidden = permission === 'unknown';
    $('permissionStatus').textContent = permission === 'denied' ? '현재 브라우저가 이 사이트의 로컬 연결 권한을 차단하고 있습니다.' : permission === 'granted' ? '브라우저의 로컬 연결 권한은 허용되어 있습니다. 실행 바로가기와 연결 코드 창을 확인해 주세요.' : '로컬 연결 권한을 아직 허용하지 않았습니다. 연결하기를 누른 뒤 브라우저 안내를 확인해 주세요.';
    if (permission === 'denied') setNotice('레일노트의 로컬 연결 권한이 차단되어 있습니다. 아래 도움말에 따라 이 사이트의 권한을 허용한 뒤 새로고침해 주세요.', true);
    else if (error.status) setNotice(errorMessage(error), true);
    else setNotice('이 화면에서 실행 환경에 연결하지 못했습니다. 연결 코드 창을 먼저 열어 보세요. 코드가 보이면 실행 환경은 켜져 있으므로, 아래 브라우저 권한 안내를 확인해 주세요.', true);
  }
  async function connect({ automatic = false, starting = false } = {}) {
    if (ui.connectionPending) return;
    ui.connectionPending = true;
    $('checkConnection').disabled = true;
    $('pairButton').disabled = true;
    setNotice(starting ? 'AICE 실행을 요청했습니다. 브라우저가 앱 열기를 물으면 허용해 주세요.' : '이 PC의 실행 환경을 확인하고 있습니다. 브라우저가 연결 권한을 물으면 허용해 주세요.');
    let health;
    try {
      const deadline = Date.now() + 30000;
      while (!health) {
        try {
          health = await api('/health', { publicRequest: true, timeout: starting ? 5000 : automatic ? 5000 : 30000 });
        } catch (error) {
          if (!starting || error.status || Date.now() >= deadline) throw error;
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
      if (health.app !== 'railnote-aice') throw new Error('연결된 프로그램이 AICE 실행 환경인지 확인할 수 없습니다. AICE 실행 환경을 다시 실행해 주세요.');
      if (health.ready === false) {
        setConnected(false);
        setNotice(health.message || '실행 환경은 연결되었지만 아직 준비되지 않았습니다. 설치가 완료되었는지 실행 환경 창을 확인해 주세요.', true);
        return;
      }
      if (ui.token) {
        try { await loadApp(); return; }
        catch (error) {
          if (![401, 403].includes(error.status)) throw error;
          ui.token = ''; storage.remove(TOKEN_KEY);
        }
      }
      setConnected(false);
      $('connectionHelp').open = false;
      setNotice('실행 환경이 켜져 있습니다. 3번의 연결 코드 창을 열고 표시된 6자리 번호를 입력해 주세요.');
    } catch (error) {
      setConnected(false);
      await showConnectionFailure(error);
      if (starting && !health && !error.status) setNotice('실행 환경을 확인하지 못했습니다. Chrome의 앱 열기를 허용한 뒤 연결 확인을 누르세요. 시작할 수 없다면 최신 설치 파일이나 바탕화면 바로가기를 사용해 주세요.', true);
    } finally {
      ui.connectionPending = false;
      $('checkConnection').disabled = false;
      $('pairButton').disabled = false;
    }
  }

  async function pair() {
    if (ui.connectionPending) return;
    const code = $('pairCode').value.trim();
    if (!/^\d{6}$/.test(code)) { setNotice('연결 코드 6자리를 입력해 주세요.', true); $('pairCode').focus(); return; }
    ui.connectionPending = true;
    $('pairButton').disabled = true; $('checkConnection').disabled = true;
    setNotice('이 브라우저를 연결하고 있습니다. 브라우저가 연결 권한을 물으면 허용해 주세요.');
    try {
      const result = await post('/pair', { code }, { publicRequest: true, timeout: 30000 });
      if (!result.token) throw new Error('연결 토큰을 받지 못했습니다. 코드를 새로 확인해 주세요.');
      ui.token = result.token;
      storage.set(TOKEN_KEY, ui.token);
      $('pairCode').value = '';
      await loadApp();
    } catch (error) { await showConnectionFailure(error); }
    finally { ui.connectionPending = false; $('pairButton').disabled = false; $('checkConnection').disabled = false; }
  }

  async function loadApp() {
    if (CLOUD_RECORDS) { records(); subscribeRecords(); }
    const stateRequest = CLOUD_RECORDS ? records().load().catch(error => { throw Object.assign(error, { records: true }); }) : api('/state');
    const [catalog, state, revisions] = await Promise.all([api('/catalog'), stateRequest, loadPromptRevisions()]);
    if (!Array.isArray(catalog.questions)) throw new Error('catalog.questions must be an array');
    if (!catalog.questions.length) {
      ui.catalog = catalog; setConnected(true);
      document.getElementById('connectionView').hidden = true;
      document.getElementById('emptyCatalog').hidden = false;
      document.body.classList.add('empty-catalog');
      document.getElementById('builderView').hidden = true;
      return;
    }
    ui.catalog = catalog;
    await initExams();
    ui.promptRevisions = revisions?.items || new Map();
    ui.promptRevisionVersion = revisions?.version || '';
    ui.referenceLayouts = revisions?.codeLayouts || new Map();
    ui.questions = new Map(catalog.questions.map(q => [q.id, q]));
    installRecordState(state);
    ui.recordsReady = true;
    let restored = false;
    if (CLOUD_RECORDS) restored = restoreCloudDraft();
    else try {
      const draft = JSON.parse(storage.get(DRAFT_KEY) || 'null');
      if (draft && draft.answers && draft.apiBase === API_BASE) {
        ui.answers = { ...ui.answers, ...draft.answers };
        for (const [id, answer] of Object.entries(draft.answers)) {
          if (typeof answer.code === 'string' && answer.code !== (ui.recordBaseline?.answers?.[id]?.code || '')) ui.unsavedCodes.set(id, answer.code);
        }
        if (draft.session?.ids?.every(id => ui.questions.has(id))) ui.session = draft.session;
        restored = true;
      }
    } catch { /* An invalid local backup cannot replace server data. */ }
    setConnected(true);
    $('retryCloudRecords').hidden = true;
    await updateRuntimeSession();
    $('totalQuestions').textContent = catalog.questions.length;
    $('totalRounds').textContent = catalog.rounds?.length || new Set(catalog.questions.map(q => q.round)).size;
    renderCategories(); renderRounds(); renderBuilder(); renderRecordNotices(); updateSaveStatus();
    showView('builder');
    if (restored) { markDirty(); toast('다른 기록과 충돌하지 않는 미저장 변경을 복구했습니다.'); await flushSave(); }
    if (ui.pendingParentView) {
      const view = ui.pendingParentView; ui.pendingParentView = null;
      await parentNavigate(view);
    }
  }

  async function loadPromptRevisions() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch('/aice/prompt-revisions.json', { cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
      if (!response.ok) return null;
      const data = await response.json();
      if (!data || !Array.isArray(data.items)) return null;
      const items = new Map();
      for (const revision of data.items) if (revision && typeof revision.id === 'string') items.set(revision.id, revision);
      // These layouts contain only whitespace changes verified against Python ASTs.
      // Exact source matching preserves unfamiliar or newer runtime solutions.
      const codeLayouts = new Map();
      for (const layout of data.code_layouts || []) {
        if (typeof layout?.before === 'string' && typeof layout?.after === 'string') {
          codeLayouts.set(layout.before.trimEnd(), layout.after);
        }
      }
      return { items, version: String(data.version || ''), codeLayouts };
    } catch { return null; }
    finally { clearTimeout(timer); }
  }
  function promptRevisionMatches(question, revision) {
    if (!revision || revision.id !== question.id) return false;
    for (const field of ['before_original_prompt', 'after_original_prompt', 'before_prompt', 'after_prompt']) if (typeof revision[field] !== 'string') return false;
    if (!revision.after_prompt.trim()) return false;
    // Recognize explicitly reviewed earlier prompt versions when revisions build on one another.
    const compatible = field => Array.isArray(revision[field]) ? revision[field].filter(value => typeof value === 'string') : [];
    const originalMatches = typeof question.original_prompt === 'string' && [revision.before_original_prompt, revision.after_original_prompt, ...compatible('compatible_original_prompts')].includes(question.original_prompt);
    const displayedMatches = typeof question.prompt === 'string' && [revision.before_prompt, revision.after_prompt, ...compatible('compatible_prompts')].includes(question.prompt);
    return originalMatches && displayedMatches;
  }
  function questionWithPromptRevision(question) {
    const revision = [ui.promptRevisions.get(question.id), question.prompt_revision].find(item => promptRevisionMatches(question, item));
    if (!revision) return { ...question, prompt_revision: null };
    return { ...question, prompt: revision.after_prompt, prompt_revision: revision };
  }
  function isHeadingOnlyPrompt(prompt) {
    const lines = String(prompt || '').split(/\r?\n/).map(line => line.trim()).filter(line => line && line !== '*이탤릭체 텍스트*');
    return lines.length > 0 && lines.every(line => /^#{1,6}\s*\S/.test(line));
  }
  function revisionChangeText(change) {
    if (typeof change === 'string') return change;
    if (!change || typeof change !== 'object') return '';
    if (typeof change.detail === 'string') return change.detail;
    if (typeof change.description === 'string') return change.description;
    if (typeof change.before === 'string' && typeof change.after === 'string') return `${change.before} → ${change.after}`;
    return '';
  }
  function renderPromptRevision(revision) {
    const box = $('promptRevisionBox');
    box.hidden = !revision; box.open = false;
    if (!revision) return;
    const dateText = String(revision.revised_at || '');
    const date = new Date(dateText);
    $('promptRevisionDate').textContent = dateText && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Seoul' }).format(date) : dateText;
    $('promptRevisionDate').dateTime = dateText;
    $('promptRevisionReason').innerHTML = markdown(typeof revision.reason === 'string' ? revision.reason : '문제에서 사용할 입력과 요구 사항을 명확히 했습니다.');
    const basis = (Array.isArray(revision.basis) ? revision.basis : []).filter(item => item && (item.question_id || item.detail));
    $('promptRevisionBasisSection').hidden = !basis.length;
    $('promptRevisionBasis').innerHTML = basis.map(item => `<li>${item.question_id ? `<span class="revision-question-id">${escapeHTML(item.question_id)}</span> ` : ''}${inlineMarkdown(item.detail || '')}</li>`).join('');
    const changes = (Array.isArray(revision.changes) ? revision.changes : []).map(revisionChangeText).filter(Boolean);
    $('promptRevisionChangesSection').hidden = !changes.length;
    $('promptRevisionChanges').innerHTML = changes.map(item => `<li>${inlineMarkdown(item)}</li>`).join('');
    $('promptRevisionBeforeNotice').hidden = !isHeadingOnlyPrompt(revision.before_original_prompt);
    $('promptRevisionBefore').innerHTML = markdown(revision.before_original_prompt || '(원문 지문이 비어 있었습니다.)');
    $('promptRevisionAfter').innerHTML = markdown(revision.after_prompt);
  }

  function makeId() { return globalThis.crypto?.randomUUID?.() || `aice-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
  function categoryLabel(id) { return ui.catalog?.categories?.find(c => c.id === id)?.label || id || '연습'; }
  function normalizeStatus(status) {
    if (['complete', 'completed', 'done'].includes(status)) return 'complete';
    if (['wrong', 'review', 'retry'].includes(status)) return 'wrong';
    return 'unattempted';
  }
  function answerFor(id) {
    if (!ui.answers[id]) ui.answers[id] = { code: '', note: '', status: 'unattempted', bookmark: false };
    return ui.answers[id];
  }
  function hasResumableSession() {
    const session = ui.session;
    if (examFinished()) return false;
    return Boolean(session?.ids?.length && (session.mode !== 'practice' ||
      session.ids.some(id => normalizeStatus(ui.answers[id]?.status) === 'unattempted')));
  }
  function currentId() { return ui.session?.ids?.[ui.session.index]; }
  function apiMode() { return ui.session?.mode === 'exam' ? 'exam' : 'practice'; }

  const CATEGORY_WORKFLOW = [
    'load_merge', 'visualization', 'cleaning', 'missing', 'features', 'encoding',
    'unsupervised', 'split_scale', 'machine_learning', 'deep_learning', 'training', 'evaluation'
  ];
  function orderedCategories(categories) {
    const positions = new Map(CATEGORY_WORKFLOW.map((id, index) => [id, index]));
    return [...categories].sort((a, b) =>
      (positions.get(a.id) ?? CATEGORY_WORKFLOW.length) - (positions.get(b.id) ?? CATEGORY_WORKFLOW.length)
    );
  }

  function renderCategories() {
    $('categoryGrid').innerHTML = '';
    for (const [index, category] of orderedCategories(ui.catalog.categories || []).entries()) {
      const numberedLabel = `${index + 1}. ${category.label}`;
      const available = ui.catalog.questions.filter(q => q.category === category.id).length;
      const card = document.createElement('div'); card.className = 'category-card';
      card.dataset.categoryId = category.id;
      const checkboxId = `category-${category.id}`;
      const inputId = `count-${category.id}`;
      card.innerHTML = `<label for="${escapeHTML(checkboxId)}"><input type="checkbox" id="${escapeHTML(checkboxId)}" data-category="${escapeHTML(category.id)}"><span>${escapeHTML(numberedLabel)}<small class="category-meta">전체 ${available}문항<span class="category-completion" hidden>✓ 완료</span></small></span></label><div class="category-counter"><input type="number" id="${escapeHTML(inputId)}" aria-label="${escapeHTML(category.label)} 선택 문항 수" min="1" max="${available}" value="${available}" disabled><span>문제</span></div>`;
      const checkbox = card.querySelector('input[type=checkbox]');
      const count = card.querySelector('input[type=number]');
      checkbox.disabled = !available;
      checkbox.addEventListener('change', () => {
        count.disabled = !checkbox.checked; card.classList.toggle('selected', checkbox.checked);
        if (checkbox.checked) ui.categoryCounts.set(category.id, Math.max(1, Math.min(available, Number(count.value) || 1)));
        else ui.categoryCounts.delete(category.id);
        updateSelection();
      });
      count.addEventListener('input', () => {
        const value = Math.max(1, Math.min(available, Number(count.value) || 1));
        ui.categoryCounts.set(category.id, value); updateSelection();
      });
      count.addEventListener('change', () => { count.value = ui.categoryCounts.get(category.id) || available; });
      $('categoryGrid').append(card);
    }
  }

  function roundTitle(round) { return String(round.title || `${round.id}회`).replace(/^AICE[_\s]*모의고사\s*\d+회[_\s]*/, '').replace(/의 사본$/, '').trim(); }
  const solvedRounds = new Set();
  const solvedExamQuestions = new Set();
  function rememberRound(round, grades) {
    for (const [id, grade] of Object.entries(grades || {})) {
      if (['correct','partial','wrong','error'].includes(grade?.status)) solvedExamQuestions.add(id);
    }
    const ids = ui.catalog.questions.filter(q=>String(q.round)===String(round)).map(q=>q.id);
    if (ids.length && ids.every(id=>['correct','partial','wrong','error'].includes(grades?.[id]?.status))) {
      solvedRounds.add(String(round));
    }
  }
  function refreshRoundMarks() {
    for (const card of $('roundGrid').children) {
      const done = solvedRounds.has(card.querySelector('input').value);
      card.classList.toggle('round-complete',done);
      card.querySelector('.round-completion').hidden = !done;
    }
  }
  function renderRounds() {
    $('roundGrid').innerHTML = '';
    for (const round of ui.catalog.rounds || []) {
      const count = ui.catalog.questions.filter(q => String(q.round) === String(round.id)).length;
      const card = document.createElement('label'); card.className = 'round-card';
      card.innerHTML = `<input type="radio" name="examRound" value="${escapeHTML(round.id)}"><div><strong>${escapeHTML(round.id)}회 · ${escapeHTML(roundTitle(round))}</strong><span>${count}문항 · 원래 순서대로 풀기</span><span class="round-completion" hidden>✓ 전 문항 풀이 완료</span></div>`;
      card.querySelector('input').addEventListener('change', () => {
        ui.selectedRound = round.id;
        for (const el of $('roundGrid').children) el.classList.toggle('selected', el === card);
        updateSelection();
      });
      $('roundGrid').append(card);
    }
    refreshRoundMarks();
  }
  const excludedReviewIds = new Set();
  function markedReviewQuestions() {
    return ui.catalog.questions.filter(q => {
      const answer = ui.answers[q.id] || {};
      return normalizeStatus(answer.status) === 'wrong' || answer.bookmark;
    });
  }
  function visibleReviewQuestions() {
    const category = $('reviewCategory').value;
    return markedReviewQuestions().filter(q => (!category || q.category === category) && ($('reviewMark').value !== 'bookmark' || ui.answers[q.id]?.bookmark));
  }
  function reviewFunctionText(id) {
    const names = functionsByQuestion.get(id);
    if (names?.length) return names.join(' · ');
    if (functionsByQuestion.size) return '등록된 함수 없음';
    return '함수 목록 불러오는 중…';
  }
  function renderReviewList() {
    const questions = markedReviewQuestions();
    const counts = new Map();
    for (const q of questions) counts.set(q.category, (counts.get(q.category) || 0) + 1);
    const select = $('reviewCategory');
    const previous = select.value;
    select.replaceChildren(new Option(`전체 유형 (${questions.length})`, ''));
    for (const category of orderedCategories(ui.catalog.categories)) {
      if (counts.has(category.id)) select.add(new Option(`${category.label} (${counts.get(category.id)})`, category.id));
    }
    select.value = counts.has(previous) ? previous : '';
    select.disabled = !questions.length;
    const visible = visibleReviewQuestions();
    $('reviewList').innerHTML = visible.map(q => {
      const answer = ui.answers[q.id];
      const marks = [normalizeStatus(answer.status) === 'wrong' && '다시 풀기', answer.bookmark && '★ 주의 표시'].filter(Boolean).join(' · ');
      const id = escapeHTML(q.id);
      return `<li><label class="review-question">
        <input type="checkbox" data-review-id="${id}" ${excludedReviewIds.has(q.id) ? '' : 'checked'}>
        <span class="review-question-text"><small>${escapeHTML(q.round)}회 ${escapeHTML(q.number)}번 · ${escapeHTML(categoryLabel(q.category))} · ${marks}</small>
        <strong>${escapeHTML(q.title)}</strong><code data-review-functions="${id}">${escapeHTML(reviewFunctionText(q.id))}</code></span>
      </label><button type="button" class="button quiet" data-review-open="${id}" aria-label="${id} 바로 풀기">바로 풀기</button></li>`;
    }).join('');
    $('reviewEmpty').hidden = !!visible.length;
    if (visible.length && !functionsByQuestion.size) {
      const refreshFunctions = message => {
        for (const el of $('reviewList').querySelectorAll('[data-review-functions]')) {
          el.textContent = message || reviewFunctionText(el.dataset.reviewFunctions);
        }
      };
      fetchFunctionReference().then(() => refreshFunctions(), () => refreshFunctions('함수 목록을 불러오지 못했습니다.'));
    }
    updateSelection();
  }
  function renderBuilder() {
    if (!ui.catalog) return;
    for (const card of $('categoryGrid').children) {
      const questions = ui.catalog.questions.filter(q => q.category === card.dataset.categoryId);
      const isDone = q => solvedExamQuestions.has(q.id) || ['complete', 'wrong'].includes(normalizeStatus(ui.answers[q.id]?.status));
      const original = questions.filter(q => Number(q.round) <= 20);
      const samples = questions.filter(q => Number(q.round) > 20);
      const count = original.filter(isDone).length;
      const completed = original.length > 0 && count === original.length;
      const sampleCount = samples.filter(isDone).length;
      card.querySelector('.category-completion').textContent = (completed ? '✓ 완료' : count + ' / ' + original.length + '문항 풀이') + (samples.length ? ' · 추가 샘플 ' + sampleCount + '/' + samples.length : '');
      card.classList.toggle('category-complete', completed);
      card.querySelector('.category-completion').hidden = false;
    }
    const validResume = hasResumableSession();
    $('resumeCard').hidden = !validResume;
    if (validResume) {
      const q = ui.questions.get(currentId());
      $('resumeDescription').textContent = (gradedExam() ? '이 PC의 실행 기록 복원 · ' : '') + `${modeLabel(ui.session.mode)} · ${ui.session.index + 1}/${ui.session.ids.length}번 · ${q?.title || ''}`;
    }
    setBuilderMode(ui.builderMode);
  }
  let functionReference;
  let functionReferenceRequest;
  let functionsByQuestion = new Map();
  let loadingFunctionReference = false;
  let functionReferenceSearchActive = false;
  let openReferenceGroups = new Set();

  const QUEUE_FUNCTIONS = {
    load_merge: /^(?:pd\.(?:read_csv|read_json|merge|concat)|head|info)$/,
    visualization: /^sns\.\w+$/,
    cleaning: /^(?:drop|astype|replace)$/,
    missing: /^(?:dropna|fillna|mean|median|mode)$/,
    features: /^(?:pd\.to_datetime|dt\.total_seconds|np\.log1p|astype|map|replace|drop)$/,
    encoding: /^(?:pd\.get_dummies|LabelEncoder|astype|map)$/,
    split_scale: /^(?:train_test_split|\w+Scaler)$/,
    machine_learning: /^(?:[A-Z]\w*(?:Classifier|Regressor)|LinearRegression|LogisticRegression|Ridge|Lasso|ElasticNet|SVR|SVC)$/,
    deep_learning: /^(?:Sequential|Dense)$/,
    training: /^(?:EarlyStopping|ModelCheckpoint|ReduceLROnPlateau|plt\.plot)$/,
    evaluation: /^(?:\w+_score|mean_\w+_error|classification_report|confusion_matrix)$/,
    unsupervised: /^(?:PCA|KMeans|DBSCAN|AgglomerativeClustering)$/
  };

  function fetchFunctionReference() {
    functionReferenceRequest ||= fetch('function-reference.json', { signal: AbortSignal.timeout(5000) })
      .then(async response => {
        if (!response.ok) throw new Error('함수 정리 파일을 불러오지 못했습니다.');
        const data = await response.json();
        const byQuestion = new Map();
        for (const { items } of data.groups) {
          for (const [label, , , appearances] of items) {
            const name = label.replace(/\(\)$/, '');
            for (const id of appearances.split(', ')) {
              if (!byQuestion.has(id)) byQuestion.set(id, []);
              byQuestion.get(id).push(name);
            }
          }
        }
        functionsByQuestion = byQuestion;
        if (ui.view === 'workspace' && ui.question) renderQueue({ followCurrent: true });
        return data;
      }).catch(error => {
        functionReferenceRequest = null;
        throw error;
      });
    return functionReferenceRequest;
  }

  function queueFunctionNames(q) {
    const functions = functionsByQuestion.get(q.id) || [];
    const preferred = functions.filter(name => QUEUE_FUNCTIONS[q.category]?.test(name));
    if (preferred.length) return preferred.slice(0, 2);
    return functions.filter(name => !/^(?:print|head|info|copy)$/.test(name)).slice(0, 1);
  }

  function referenceText(text) {
    return escapeHTML(text.replaceAll('\\|', '|'))
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }
  function referenceTable(label, headers, rows) {
    return `<div class="reference-table" tabindex="0" role="region" aria-label="${escapeHTML(label)}"><table><thead><tr>${headers.map(header => `<th scope="col">${escapeHTML(header)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }
  function renderFunctionReference() {
    if (!functionReference) return;
    const search = $('functionSearch').value.trim().toLowerCase();
    const groups = $('functionReferenceGroups');
    if (!functionReferenceSearchActive) {
      openReferenceGroups = new Set([...groups.querySelectorAll('.reference-group[open]')].map(group => group.dataset.group));
    }
    functionReferenceSearchActive = Boolean(search);
    let count = 0;
    groups.innerHTML = functionReference.groups.map(({ name, items }) => {
      const rows = items.filter(([label, description, , appearances]) =>
        !search || [name, label, description].some(value => value.toLowerCase().includes(search)) ||
        appearances.split(', ').includes(search)
      ).sort((a, b) => b[2] - a[2]).map(([label, description, total, , [code, question]]) => {
        const [round, number] = question.split('-');
        return `<tr><td class="reference-frequency">${total}</td><th scope="row"><code>${escapeHTML(label)}</code></th><td>${referenceText(description)}</td><td><pre class="reference-example"><code>${escapeHTML(code)}</code></pre><small class="reference-example-source">${escapeHTML(round)}회 ${escapeHTML(number)}번</small></td></tr>`;
      });
      count += rows.length;
      if (!rows.length) return '';
      const open = search || openReferenceGroups.has(name) ? ' open' : '';
      return `<details class="reference-group" data-group="${escapeHTML(name)}"${open}><summary>${escapeHTML(name)}</summary>${referenceTable(name, ['빈도수', '함수·메서드', '쓰임', '실제 예문'], rows)}</details>`;
    }).join('');
    $('functionReferenceStatus').textContent = search ? (count ? `${count}개 검색 결과` : '일치하는 함수가 없습니다.') : '';
    $('functionReferenceDetails').hidden = Boolean(search);
  }
  async function loadFunctionReference() {
    if (functionReference || loadingFunctionReference) return;
    loadingFunctionReference = true;
    $('retryFunctionReference').hidden = true;
    $('functionReferenceStatus').textContent = '함수 정리를 불러오는 중…';
    try {
      const data = await fetchFunctionReference();
      const expressions = data.expressions.map(row => `<tr>${row.map(item => `<td>${referenceText(item)}</td>`).join('')}</tr>`);
      $('functionReferenceExpressions').innerHTML = referenceTable('속성과 인덱싱', ['표현', '쓰임', '문항'], expressions);
      $('functionReferenceNotes').innerHTML = data.notes.map(note => `<li>${referenceText(note)}</li>`).join('');
      functionReference = data;
      $('functionSearch').disabled = false;
      renderFunctionReference();
    } catch {
      $('functionReferenceStatus').textContent = '함수 정리를 불러오지 못했습니다.';
      $('retryFunctionReference').hidden = false;
    } finally {
      loadingFunctionReference = false;
    }
  }

  function isBuilderReference(mode) {
    return mode === 'reference' || mode === 'seaborn';
  }

  function setBuilderMode(mode) {
    ui.builderMode = mode;
    document.querySelectorAll('[data-builder-mode]').forEach(button => {
      const active = button.dataset.builderMode === mode;
      button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
    });
    $('builderLayout').hidden = isBuilderReference(mode);
    $('functionReference').hidden = mode !== 'reference';
    $('seabornReference').hidden = mode !== 'seaborn';
    if (mode === 'reference') void loadFunctionReference();
    if (isBuilderReference(mode)) return;
    $('practiceOptions').hidden = mode !== 'practice';
    $('examOptions').hidden = mode !== 'exam';
    $('reviewOptions').hidden = mode !== 'review';
    $('shuffleLabel').hidden = mode === 'exam';
    $('examAnswerModeLabel').hidden = mode !== 'exam';
    $('prepNote').hidden = mode === 'review';
    $('prepExplanation').textContent = mode === 'exam' ? '정답모드를 체크하면 해설 코드로 시작합니다. 실행할 때마다 채점하며 해설은 별도 환경에서 처리합니다. 첫 채점과 모델 학습은 시간이 걸릴 수 있습니다.' : '실행·변수 확인 시 데이터를 준비';
    if (mode === 'review') renderReviewList();
    else updateSelection();
  }
  function updateSelection() {
    if (isBuilderReference(ui.builderMode)) return;
    let count = 0, description = '';
    if (ui.builderMode === 'practice') {
      count = [...ui.categoryCounts.values()].reduce((a, b) => a + b, 0);
      description = ui.categoryCounts.size ? `${ui.categoryCounts.size}개 유형 선택\n시작 데이터 준비` : '연습할 유형은 하나 이상 선택';
      const checkedCount = $('categoryGrid').querySelectorAll('input[type=checkbox]:checked').length;
      $('selectAllCategories').textContent = checkedCount === ui.catalog.categories.length ? '전체 해제' : '전체 선택';
    } else if (ui.builderMode === 'exam') {
      count = ui.catalog.questions.filter(q => String(q.round) === String(ui.selectedRound)).length;
      description = count ? `${ui.selectedRound}회 전체를 원래 순서대로 풉니다. 변수와 모델은 다음 문항으로 이어집니다.` : '연습할 모의고사 회차를 선택해 주세요.';
    } else {
      const visible = visibleReviewQuestions();
      count = visible.filter(q => !excludedReviewIds.has(q.id)).length;
      description = visible.length ? `${$('reviewCategory').value ? categoryLabel($('reviewCategory').value) : '전체 유형'} · ${visible.length}문제 중 ${count}문제 선택` : '';
      $('toggleReviewSelection').hidden = !visible.length;
      $('toggleReviewSelection').textContent = count === visible.length ? '전체 해제' : '전체 선택';
    }
    $('selectedCount').textContent = count; $('setDescription').textContent = description;
    $('startButton').disabled = count === 0;
    $('startButton').textContent = ui.builderMode === 'exam' ? '회차 모의 시작' : ui.builderMode === 'review' ? '선택한 문제 풀기' : '연습 시작';
  }
  function shuffled(array) {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
    return result;
  }
  function modeLabel(mode) { return mode === 'exam' ? '회차 모의' : mode === 'review' ? '오답·북마크 복습' : '혼합 연습'; }
  let startingSet = false;
  async function startSet(reviewId) {
    const mode = ui.builderMode;
    if (startingSet || isBuilderReference(mode) || isUnavailableDuringJob()) return;
    startingSet = true;
    try {
      if (CLOUD_RECORDS && ui.remotePending) {
        await refreshAccountRecords();
        if (mode !== ui.builderMode) return;
      }
      await openSelectedSet(mode, reviewId);
    } finally {
      startingSet = false;
      updateSelection();
    }
  }
  // Keep the chosen order within each group. Resuming a saved set bypasses this.
  function mixedStart(ids) {
    const status = id => normalizeStatus(ui.answers[id]?.status);
    const hasUnattempted = ids.some(id => status(id) === 'unattempted');
    if (hasUnattempted && isMixedPractice() && hasResumableSession()) return { ids, index: 0 };
    const target = hasUnattempted ? 'unattempted' : 'wrong';
    const earlier = [], remaining = [];
    for (const id of ids) {
      if (status(id) === target) remaining.push(id);
      else earlier.push(id);
    }
    return { ids: earlier.concat(remaining), index: remaining.length ? earlier.length : 0 };
  }
  async function openSelectedSet(mode, reviewId) {
    let ids = [];
    if (mode === 'practice') {
      for (const [category, count] of ui.categoryCounts) {
        const available = ui.catalog.questions.filter(q => q.category === category).map(q => q.id);
        ids.push(...shuffled(available).slice(0, count));
      }
    } else if (mode === 'exam') {
      ids = ui.catalog.questions.filter(q => String(q.round) === String(ui.selectedRound)).sort((a, b) => a.number - b.number).map(q => q.id);
    } else {
      ids = visibleReviewQuestions().filter(q => reviewId ? q.id === reviewId : !excludedReviewIds.has(q.id)).map(q => q.id);
    }
    if (!ids.length) {
      if (mode === 'review') renderBuilder();
      return;
    }
    if (mode !== 'exam' && $('shuffleQuestions').checked) ids = shuffled(ids);
    $('startButton').disabled = true;
    await flushSave();
    const start = mode === 'practice' ? mixedStart(ids) : { ids, index: 0 };
    ui.queueOrder = 'default';
    ui.session = { ...start, mode, session_id: makeId(), created_at: new Date().toISOString() };
    if (mode === 'exam') storage.set('railnote.aice.starter.answerMode.' + ui.session.session_id, $('examAnswerMode').checked ? '1' : '0');
    ui.question = null;
    await updateRuntimeSession();
    if (mode==='exam' && !(await enterExam(true))) return;
    if (mode!=='exam' && attempt) { attempt=null; ui.outputs.clear(); }
    markDirty();
    await openQuestion(start.index);
  }

  function markDirty() {
    ui.revision++;
    $('saveStatus').textContent = CLOUD_RECORDS ? '계정 기록 저장 중…' : '저장 중…'; $('saveStatus').classList.remove('error');
    backupDraft();
    clearTimeout(ui.saveTimer);
    ui.saveTimer = setTimeout(() => { flushSave().catch(() => {}); }, 650);
  }
  function backupDraft() {
    if (CLOUD_RECORDS) {
      if (ui.recordsReady && recordScope) storage.set(DRAFT_KEY, JSON.stringify(draftChanges()));
    } else if (ui.connected) storage.set(DRAFT_KEY, JSON.stringify({ apiBase: API_BASE, answers: ui.answers, session: ui.session }));
  }
  // The SQLite journal is the offline outbox. The cloud snapshot is acknowledged
  // only after Firestore has atomically accepted the header and every chunk.
  const examCloud = () => CLOUD_RECORDS && ui.catalog?.examScoring===2 && parentRecords?.examCloud;
  let syncMessage='',uploads=Promise.resolve(),syncFault='', cloudTimer;
  const remoteHeads=new Map(), dirtyAttempts=new Set();
  const syncTimeout = async promise => {
    let token;
    try { return await Promise.race([promise,new Promise((_,reject)=>{
      token=setTimeout(()=>reject(Error('서버 응답 대기 중')),9000);
    })]); } finally { clearTimeout(token); }
  };
  function cloudStatus(text,error='') {
    syncMessage=text; syncFault=error;
    $('examCloudState').textContent=error || text;
    $('examCloudState').classList.toggle('error',!!error);
    if (gradedExam() && ui.view==='workspace') updateSaveStatus();
  }
  function syncWarning() {
    cloudStatus('이 PC에 저장됨','서버 동기화 대기 · 이 PC에 저장됨');
  }
  async function runtimeFor(session) {
    const bytes=new TextEncoder().encode(recordScope+'\u0000'+session);
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    return 'acct-'+[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function pushExam(sid) {
    const cloud=examCloud(); if (!cloud) return;
    const packet=await examRPC('export',{session_id:sid});
    if (!packet.dirty) { dirtyAttempts.delete(sid); return; }
    if (sid!==await runtimeFor(packet.session)) throw Error('계정에 속하지 않는 시험입니다.');
    const ok=await syncTimeout(cloud.publish(packet));
    if (!ok) {
      cloudStatus('이 PC에 저장됨','다른 기기의 변경과 겹칩니다. 성적 이력에서 이 PC의 기록을 분리해 주세요.');
      return;
    }
    const {dirty}=await examRPC('ack',{session_id:sid,revision:packet.revision,updated:packet.updated,base:packet.base});
    remoteHeads.set(packet.session,{session:packet.session,qid:packet.current,round:String(packet.round),
      updated:packet.updated,revision:packet.revision,report:packet.report});
    if (!dirty) dirtyAttempts.delete(sid);
    else queueExamUpload(sid);
  }
  function uploadNow(sid) {
    if(!examCloud()) return Promise.resolve();
    if(sid) dirtyAttempts.add(sid);
    clearTimeout(cloudTimer);
    uploads=uploads.catch(()=>{}).then(async()=>{
      for(const key of [...dirtyAttempts]) {
        try { await pushExam(key); } catch { syncWarning(); break; }
      }
      if (!dirtyAttempts.size) cloudStatus('계정에 저장됨');
    });
    return uploads;
  }
  function queueExamUpload(sid) {
    if (!examCloud()) return;
    dirtyAttempts.add(sid);
    cloudStatus('시험 동기화 중…');
    clearTimeout(cloudTimer);
    cloudTimer=setTimeout(()=>uploadNow(),800);
  }
  async function mergeHistory(items) {
    if(!examCloud()) return items;
    let server;
    try {
      await uploads;
      server=await syncTimeout(examCloud().list());
      remoteHeads.clear();
      for (const header of server) remoteHeads.set(header.session,header);
    } catch { syncWarning(); return items; }
    const bySession=new Map(server.map(r=>[r.session,r]));
    let conflict=false;
    for (const row of items) {
      const other=remoteHeads.get(row.session);
      if(!row.dirty && other) continue;
      if(other && row.base!==other.revision) {
        const packet=await examRPC('export',{session_id:row.sid});
        if(packet.revision!==other.revision) {
          conflict=true; row.conflict=true;
          bySession.set('local:'+row.session,row);
          continue;
        }
      }
      bySession.set(row.session,row);
      if(row.dirty) queueExamUpload(row.sid);
    }
    if(conflict) cloudStatus('이 PC에 저장됨','일부 기록이 다른 기기의 변경과 겹칩니다. 이 PC 기록을 별도 저장해 주세요.');
    else if(!dirtyAttempts.size) cloudStatus('계정 동기화됨');
    return [...bySession.values()].sort((a,b)=>b.updated.localeCompare(a.updated));
  }
  async function saveSeparate(item) {
    const newSession=makeId();
    const newSid=await runtimeFor(newSession);
    await examRPC('branch',{session_id:item.sid,newSession,newSid,updated:item.updated});
    dirtyAttempts.delete(item.sid);
    await uploadNow(newSid);
    await showHistory();
  }
  function reviewRemote(runs) {
    if(!runs.length) return Promise.resolve(true);
    const dialog=$('reviewRemote'),body=$('reviewRemoteList');
    body.replaceChildren();
    for(const [id,code] of runs) {
      const details=document.createElement('details');
      details.append(scoreNode('summary','',id+' 실행 코드'),scoreNode('pre','',code));
      body.append(details);
    }
    dialog.returnValue='cancel';
    return new Promise(resolve=>{
      dialog.addEventListener('close',()=>resolve(dialog.returnValue==='restore'),{once:true});
      dialog.showModal();
    });
  }
  async function pullExam(sid,session) {
    if(!examCloud()) return true;
    await uploads;
    const local=(await examRPC('list')).items.find(i=>i.sid===sid);
    let remote;
    try { remote=await syncTimeout(examCloud().head(session)); }
    catch {
      syncWarning();
      if(!local) throw Error('다른 기기의 시험 기록을 확인하려면 인터넷 연결이 필요합니다.');
      return true;
    }
    if(!remote || remote.revision===local?.base) return true;
    if(local?.dirty) {
      await uploadNow(sid);
      if(dirtyAttempts.has(sid)) throw Error('양쪽 기기의 기록을 보존했습니다. 성적 이력에서 이 PC 기록을 별도 저장해 주세요.');
      return true;
    }
    if(remote.report) { showReport(remote.report); return false; }
    const packet=await syncTimeout(examCloud().download(remote));
    const request={session_id:sid,session,base:local?.base||'',packet};
    const {runs}=await examRPC('review',request);
    if(!(await reviewRemote(runs))) return false;
    if(sid!==ui.runtimeSessionId) return false;
    await examRPC('receive',{...request,reviewed:packet.revision});
    cloudStatus('계정 동기화됨');
    return true;
  }
  window.addEventListener('online',()=>{if(examCloud()) loadExamHistory().then(()=>uploadNow()).catch(syncWarning);});


  // Exam attempts are scoped to this PC and account, separate from practice records.
  let examScope = '', attempt = null, history = [];
  const gradedExam = () => apiMode() === 'exam' && !!ui.catalog?.examGrading;
  const examRPC = (action, values={}) => post('/exam', {scope:examScope,action,...values});
  const gradeLabels = {correct:'정답', partial:'부분 정답', wrong:'오답', error:'실행 오류', unknown:'채점 보류'};
  const when = value => new Date(value).toLocaleString('ko-KR',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const localKey = (sid,id) => 'railnote.aice.starter.exam.' + sid + '.' + id;
  const drafts = new Map();
  const pendingSaves = new Map();
  let examSave = Promise.resolve(), saveDelay;
  function attemptGrade(id) {
    if (!gradedExam() || attempt?.sid !== ui.runtimeSessionId) return null;
    const row = attempt.answers[id];
    return row?.code === examCode(id) ? row.grade : null;
  }
  function saveLabel() {
    return pendingSaves.size ? '시험 기록 저장 중…' : (syncFault || syncMessage || '시험 기록 · 이 PC');
  }
  function examCode(id, value) {
    const sid = runtimeSessionId(), key = localKey(sid,id);
    if (value === undefined) {
      if (drafts.has(key)) return drafts.get(key);
      const pending = storage.get(key);
      if (pending !== null) return pending;
      if (attempt?.sid === sid && attempt.answers[id]) return attempt.answers[id].code;
      try { return sessionStorage.getItem(key) || ''; } catch { return ''; }
    }
    if (drafts.get(key) === value) return;
    drafts.set(key,value);
    const stored = storage.set(key,value);
    if (gradedExam() && attempt?.sid===sid && !attempt.report) {
      pendingSaves.set(key,{session_id:sid,question_id:id,code:value});
      clearTimeout(saveDelay);
      saveDelay = setTimeout(()=>flushExam().catch(showExamError),stored ? 350 : 0);
      updateSaveStatus();
    } else if (!stored) toast('이 브라우저에 모의고사 코드를 저장할 공간이 부족합니다.');
  }
  function showExamError(error) {
    $('saveStatus').textContent = '시험 저장 확인 필요';
    $('saveStatus').classList.add('error');
    toast(errorMessage(error));
  }
  function flushExam() {
    clearTimeout(saveDelay);
    if (!pendingSaves.size) return examSave.catch(()=>{});
    examSave = examSave.catch(()=>{}).then(async()=>{
      for (const [key,item] of [...pendingSaves]) {
        if (pendingSaves.get(key)!==item) continue;
        await examRPC('save',item);
        queueExamUpload(item.session_id);
        if (pendingSaves.get(key)===item) {
          pendingSaves.delete(key);
          if (storage.get(key)===item.code) storage.remove(key);
          try { sessionStorage.removeItem(key); } catch {}
        }
      }
      if (gradedExam()) { $('saveStatus').classList.remove('error'); updateSaveStatus(); }
    });
    return examSave;
  }
  async function loadExamHistory() {
    if (!ui.catalog?.examGrading) return;
    const data = await examRPC('list');
    history = await mergeHistory(data.items);
    for (const item of history) if (item.report) rememberRound(item.round,item.report.grades);
    for (const item of data.items) {
      if (item.report || !item.sid || solvedRounds.has(String(item.round))) continue;
      const local=await examRPC('open',{session_id:item.sid,session:item.session,question_id:item.qid});
      rememberRound(item.round,Object.fromEntries(Object.entries(local.answers).map(([id,row])=>[id,row.grade])));
    }
    refreshRoundMarks();
    renderBuilder();
  }
  async function initExams() {
    attempt = null; history = [];
    $('examUpdate').hidden = true;
    $('examCloudState').textContent=examCloud()?'시험 기록 확인 중…':'이 PC에 시험 기록 저장';
    $('examHistory').hidden = !ui.catalog.examGrading;
    if (!ui.catalog.examGrading) return;
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode('exam:'+(recordScope||'local')));
    examScope = [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
    try { await loadExamHistory(); } catch (error) { toast(errorMessage(error)); }
  }
  function examFinished() {
    return gradedExam() && (history.some(t=>t.session===ui.session.session_id && t.report) ||
      (attempt?.sid===ui.runtimeSessionId && !!attempt.report));
  }
  async function enterExam(fresh=false) {
    await flushExam();
    ui.outputs.clear();
    attempt = null;
    if (!gradedExam()) return true;
    const sid = runtimeSessionId();
    if(!fresh && !(await pullExam(sid,ui.session.session_id))) return false;
    const data = await examRPC('open',{session_id:sid,session:ui.session.session_id,question_id:currentId()});
    attempt = {...data,sid};
    if (data.report) { showReport(data.report); return false; }
    if (ui.session.ids.includes(data.current)) ui.session.index=ui.session.ids.indexOf(data.current);
    for (const id of ui.session.ids) {
      const key=localKey(sid,id);
      drafts.delete(key);
      const code=examCode(id);
      if (code!==undefined && code!==data.answers[id]?.code && (code || storage.get(key)!==null)) examCode(id,code);
      const grade=attemptGrade(id);
      if (grade) ui.outputs.set(id,[{...grade,type:'grade'}]);
    }
    await flushExam();
    return true;
  }
  function recordGrade(event) {
    if (!gradedExam() || !attempt || ui.replaying) return;
    const id=currentId(), code=attempt.runningCode ?? examCode(id);
    const {type,...grade}=event;
    attempt.answers[id]={code,grade};
    rememberRound(ui.questions.get(id).round,Object.fromEntries(ui.session.ids.map(key=>[key,attemptGrade(key)])));
    refreshRoundMarks();
    queueExamUpload(attempt.sid);
    renderQueue();
  }
  function scoreNode(tag,css,text) {
    const node=document.createElement(tag);
    if (css) node.className=css;
    if (text!==undefined) node.textContent=text;
    return node;
  }
  function pointsText(points,pending=false) {
    if (!Number.isFinite(points?.maxScore)) return '';
    return (pending?'—':points.score ?? 0)+' / '+points.maxScore+'점';
  }
  function appendChecks(target,grade) {
    if (!Array.isArray(grade.checks) || !grade.checks.length) return;
    const list=scoreNode('span','score-checks');
    for (const check of grade.checks) {
      const mark=scoreNode('span','score-check', (check.passed?'✓ ':'× ')+check.label);
      mark.dataset.check=check.passed?'yes':'no';
      mark.setAttribute('aria-label',(check.passed?'충족 ':'미충족 ')+check.label);
      list.append(mark);
    }
    target.append(list);
  }
  function drawGrade(event,area) {
    const card=scoreNode('section','exam-feedback');
    card.dataset.verdict=event.status;
    const title=scoreNode('strong','',gradeLabels[event.status]||'채점 보류');
    const points=pointsText(event,event.status==='unknown');
    if (points) title.append(scoreNode('span','exam-award',points));
    card.append(title);
    if (event.status!=='correct') appendChecks(card,event);
    for (const reason of event.reasons || []) {
      const line=document.createElement('p'); line.textContent=reason; card.append(line);
    }
    area.querySelector('.exam-feedback')?.remove();
    area.prepend(card); area.scrollTop=0;
  }
  function scoreText(report) {
    if (!report.pending) return report.score+'점';
    const upper=report.possible ?? Math.round(1000*(report.correct+report.pending)/report.total)/10;
    return report.score+'~'+upper+'점';
  }
  function passBadge(report) {
    const outcome=report.passed;
    const label=outcome==null?'판정 보류':outcome?'합격':'불합격';
    const badge=scoreNode('span','score-pass',label);
    badge.dataset.status=outcome==null?'pending':outcome?'pass':'fail';
    return badge;
  }
  function sectionResults(sections) {
    const group=scoreNode('section','score-sections');
    group.setAttribute('aria-label','영역별 점수');
    for (const section of sections) {
      const row=scoreNode('div','score-section');
      const track=scoreNode('span','score-track');
      track.setAttribute('aria-hidden','true');
      const earned=scoreNode('span','score-earned');
      earned.style.width=(100*section.score/section.maxScore)+'%';
      if (section.possible>section.score) {
        const possible=scoreNode('span','score-possible');
        possible.style.width=(100*section.possible/section.maxScore)+'%';
        track.append(possible);
      }
      track.append(earned);
      const value=section.possible>section.score?section.score+'~'+section.possible:String(section.score);
      const amount=scoreNode('span','score-section-value',value);
      amount.append(scoreNode('span','',' / '+section.maxScore+'점'));
      row.append(scoreNode('span','',section.label),track,amount);
      group.append(row);
    }
    return group;
  }
  async function showPreview() {
    if (ui.catalog.examScoring!==2) return showReport(scorePreview());
    if (!gradedExam() || ui.busy || !attempt) return;
    const sid=runtimeSessionId();
    const btn=$('examScore');
    btn.disabled=true;
    try {
      captureEditor();
      await flushExam();
      const {report}=await examRPC('preview',{session_id:sid});
      if (ui.runtimeSessionId===sid && ui.view==='workspace' && !ui.busy) showReport(report);
    } catch(error) {
      toast(errorMessage(error));
    } finally {
      btn.disabled=ui.busy || !ui.question;
    }
  }
  function scorePreview() {
    const ids=ui.session.ids,grades={};
    for (const id of ids) {
      const grade=attemptGrade(id);
      if (grade) grades[id]=grade;
    }
    const correct=Object.values(grades).filter(g=>g.status==='correct').length;
    return {ids,grades,round:ui.questions.get(ids[0]).round,total:ids.length,correct,
      pending:Object.values(grades).filter(g=>g.status==='unknown').length,
      score:Math.round(1000*correct/ids.length)/10};
  }
  function openScoreDialog(title) {
    $('scoreTitle').textContent=title;
    $('scoreContent').replaceChildren();
    $('scoreActions').replaceChildren();
    $('scoreError').hidden=true;
    if (!$('scoreDialog').open) $('scoreDialog').showModal();
    $('scoreContent').scrollTop=0;
  }
  function scoreButton(label,handler,primary=false) {
    const el=document.createElement('button');
    el.type='button'; el.className='button '+(primary?'primary':'secondary'); el.textContent=label;
    el.addEventListener('click',async()=>{
      if (el.disabled) return;
      el.disabled=true;
      try { await handler(); }
      catch(error) { $('scoreError').hidden=false; $('scoreError').textContent=errorMessage(error); }
      finally { el.disabled=false; }
    });
    return el;
  }
  function showReport(report) {
    const finished=!!report.finished;
    const weighted=report.scoringVersion===2 && Array.isArray(report.sections);
    openScoreDialog(report.round+'회 모의고사 · '+(finished?'성적표':'현재 점수'));
    const content=$('scoreContent'), actions=$('scoreActions');
    const count=Object.keys(report.grades).length;
    const missed=count-report.correct-report.pending-(report.partial||0);
    const summary=scoreNode('div','exam-total');
    summary.append(scoreNode('strong','',scoreText(report)));
    if (weighted) {
      summary.append(passBadge(report),scoreNode('span','score-cutoff','100점 만점 · 80점 이상 합격'));
    }
    const stats=scoreNode('div','score-stats');
    const labels=['정답 '+report.correct];
    if (weighted) labels.push('부분 정답 '+report.partial);
    labels.push('오답 및 오류 '+missed,'미응시 '+(report.total-count));
    if (report.pending) labels.push('채점 보류 '+report.pending);
    for (const label of labels) stats.append(scoreNode('span','',label));
    summary.append(stats);
    content.append(summary);
    const sections=new Map();
    if (weighted) {
      content.append(sectionResults(report.sections));
      for (const s of report.sections) sections.set(s.id,s.label);
    }
    const notes=[weighted?'문항별 배점과 부분 점수는 모의고사 자체 기준입니다.':'이전 채점 기준으로 모든 문항에 같은 점수를 배정했습니다.'];
    if (examCloud() && finished) notes.push(syncFault||syncMessage);
    if (report.pending) notes.push('채점 보류 문항은 점수 범위로 표시합니다.');
    if (!finished) notes.push('수정 후 다시 실행하지 않은 답안은 미응시로 표시합니다.');
    content.append(scoreNode('p','exam-caption',notes.join(' ')));
    const heading=scoreNode('h3','score-list-heading','문항별 결과');
    heading.append(scoreNode('span','',finished?when(report.finished):'문항을 누르면 해당 문제로 이동합니다.'));
    content.append(heading);
    report.ids.forEach((id,i)=>{
      const q=ui.questions.get(id),grade=report.grades[id];
      const points=report.questions?.[id] || grade;
      const row=scoreNode(finished?'div':'button','exam-row score-question');
      row.dataset.verdict=grade?.status||'empty';
      const label=scoreNode('span','score-name',(i+1)+'번  '+(q?.title||id));
      const verdict=scoreNode('b','score-verdict',gradeLabels[grade?.status]||'미응시');
      const section=sections.get(points?.section);
      if (section) label.append(scoreNode('span','score-category',section));
      const award=pointsText(points,grade?.status==='unknown');
      if (award) verdict.append(scoreNode('span','score-points',award));
      row.append(label,verdict);
      if (grade?.status==='partial') appendChecks(row,grade);
      if (grade?.reasons?.length) {
        const reason=document.createElement('small'); reason.textContent=grade.reasons.join('\n'); row.append(reason);
      }
      if (!finished) {
        row.type='button';
        row.addEventListener('click',()=>{ $('scoreDialog').close(); if (ui.session.index!==i) openQuestion(i).catch(showExamError); });
      }
      content.append(row);
    });
    if (finished) actions.append(scoreButton('성적 이력',showHistory));
    else {
      actions.append(scoreButton('계속 풀기',()=>$('scoreDialog').close()));
      actions.append(scoreButton('시험 종료 및 저장',()=>{
        actions.replaceChildren();
        const label=scoreNode('span','',(report.pending?'채점 보류 문항이 있습니다. ':'')+'종료하면 답안을 바꿀 수 없습니다.');
        actions.append(label,scoreButton('취소',()=>showReport(report)),scoreButton('종료 확정',finishExam,true));
      },true));
    }
  }
  async function finishExam() {
    if (!gradedExam() || ui.busy || !attempt) return;
    captureEditor();
    await flushExam();
    await flushSave();
    const {report}=await examRPC('finish',{session_id:runtimeSessionId()});
    rememberRound(report.round,report.grades); refreshRoundMarks();
    attempt.report=report;
    await uploadNow(attempt.sid);
    history.unshift({report,session:ui.session.session_id,round:report.round,updated:report.finished});
    ui.question=null; ui.ready=false;
    await showBuilder({returnToSelection:true});
    showReport(report);
  }
  async function resumeAttempt(item) {
    if (ui.busy) return;
    await flushSave();
    const ids=ui.catalog.questions.filter(q=>String(q.round)===String(item.round)).sort((a,b)=>a.number-b.number).map(q=>q.id);
    ui.question=null;
    ui.session={ids,mode:'exam',session_id:item.session,index:Math.max(0,ids.indexOf(item.qid)),created_at:item.created||item.updated};
    await updateRuntimeSession();
    if (!(await enterExam())) return;
    $('scoreDialog').close();
    markDirty();
    await openQuestion(ui.session.index);
  }
  async function showHistory() {
    await loadExamHistory();
    openScoreDialog('모의고사 기록');
    if(examCloud()) {
      const notice=scoreNode('p','exam-caption',syncFault||syncMessage);
      $('scoreContent').append(notice);
      if(syncFault) $('scoreActions').append(scoreButton('동기화 다시 시도',async()=>{await uploadNow();await showHistory();}));
    }
    const content=$('scoreContent');
    for (const done of [true,false]) {
      const title=document.createElement('h3'); title.textContent=done?'총점 이력':'진행 중인 시험'; content.append(title);
      const items=history.filter(item=>!!item.report===done);
      if (!items.length) {
        const msg=document.createElement('p'); msg.className='exam-caption';
        msg.textContent=done?'시험을 종료하면 총점과 문항별 결과가 저장됩니다.':'진행 중인 시험이 없습니다.';
        content.append(msg);
      }
      for (const item of items) {
        const row=scoreButton('',()=>item.conflict?saveSeparate(item):done?showReport(item.report):resumeAttempt(item));
        row.className='exam-row score-history';
        const title=scoreNode('span','',item.round+'회 모의고사');
        title.append(scoreNode('span','score-category',when(item.updated)));
        const value=scoreNode('b','score-history-result');
        if (done) value.append(item.report.scoringVersion===2 ? passBadge(item.report) : scoreNode('span','score-legacy','이전 기준'));
        value.append(scoreNode('span','',done?scoreText(item.report)+'  ›':'이어서 풀기  ›'));
        if(item.conflict) value.textContent='이 PC 기록 별도 저장';
        row.append(title,value); content.append(row);
      }
    }
    const note=document.createElement('p'); note.className='exam-caption';
    note.textContent='실행 환경이 종료된 경우 이 시험에서 실행에 성공한 코드만 다시 실행합니다. 학습과 파일 저장도 반복될 수 있습니다.';
    content.append(note);
  }
  function bindExam() {
    $('examHistory').addEventListener('click',()=>showHistory().catch(e=>toast(errorMessage(e))));
    $('examScore').addEventListener('click',showPreview);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden && gradedExam()) flushExam().then(()=>uploadNow()).catch(showExamError);
    });
  }


  function captureEditor() {
    const id = currentId();
    if (!id || !ui.question || ui.question.id !== id || ui.view !== 'workspace') return;
    const answer = answerFor(id);
    if (apiMode() === 'exam') examCode(id, $('codeEditor').value);
    else answer.code = $('codeEditor').value;
    answer.note = $('questionNote').value;
  }
  async function flushSave() {
    if (pendingSaves.size) await flushExam();
    clearTimeout(ui.saveTimer);
    if ((CLOUD_RECORDS ? !ui.recordsReady : !ui.connected || !ui.token) || ui.savedRevision === ui.revision) return ui.savePromise;
    captureEditor();
    const revision = ui.revision;
    const snapshot = JSON.parse(JSON.stringify({ answers: ui.answers, session: ui.session }));
    for (const id of ui.unsavedCodes.keys()) {
      if (snapshot.answers[id]) snapshot.answers[id].code = ui.recordBaseline?.answers?.[id]?.code || '';
    }
    const save = ui.savePromise.catch(() => {}).then(async () => {
      const result = CLOUD_RECORDS ? await records().save(snapshot) : await post('/state', snapshot);
      ui.recordBaseline = clone(snapshot);
      if (CLOUD_RECORDS) {
        ui.cloudSynced = result?.synced === true;
        if (Number.isFinite(result?.conflictCount)) { ui.cloudConflictCount = result.conflictCount; renderRecordNotices(); }
      }
      ui.savedRevision = Math.max(ui.savedRevision, revision);
      if (ui.savedRevision === ui.revision) {
        $('saveStatus').textContent = apiMode() === 'exam' ? saveLabel() : '저장됨'; $('saveStatus').classList.remove('error');
        if (ui.unsavedCodes.size) backupDraft(); else storage.remove(DRAFT_KEY);
        updateSaveStatus();
      } else backupDraft();
    }).catch(error => {
      $('saveStatus').textContent = CLOUD_RECORDS ? '계정 저장 확인 필요' : '저장 실패 · 작성 내용 보관 중'; $('saveStatus').classList.add('error');
      backupDraft(); throw error;
    });
    ui.savePromise = save;
    return save;
  }

  function codeChanged() {
    captureEditor();
    const id = currentId();
    if (!id) return;
    if (apiMode() === 'exam') { if (gradedExam()) {
      const grade=attemptGrade(id);
      const mark=$('questionQueue').querySelector('.queue-item.active .exam-mark');
      if (!grade && mark) { mark.remove(); $('outputArea').querySelector('.exam-feedback')?.remove(); }
      else if (grade && !mark) renderQueue();
    } updateCodePosition(); updateCodeLineNumbers(); return; }
    const savedCode = ui.savingCodes.get(id) ?? ui.recordBaseline?.answers?.[id]?.code ?? '';
    if ($('codeEditor').value === savedCode) ui.unsavedCodes.delete(id);
    else ui.unsavedCodes.set(id, $('codeEditor').value);
    backupDraft(); updateSaveStatus(); updateCodePosition(); updateCodeLineNumbers();
  }
  async function saveCode() {
    if (!ui.connected || ui.recordRefreshPromise) return;
    captureEditor();
    const pending = apiMode() === 'exam' ? new Map() : new Map(ui.unsavedCodes);
    if (apiMode() !== 'exam') ui.unsavedCodes.clear();
    for (const [id, code] of pending) ui.savingCodes.set(id, code);
    markDirty();
    try {
      await flushSave();
      if (CLOUD_RECORDS) await records().flush();
      updateSaveStatus();
    } catch (error) {
      for (const [id, code] of pending) if (!ui.unsavedCodes.has(id)) ui.unsavedCodes.set(id, code);
      backupDraft(); updateSaveStatus(); throw error;
    } finally {
      for (const [id, code] of pending) if (ui.savingCodes.get(id) === code) ui.savingCodes.delete(id);
    }
  }

  function scrollQueueToCurrent() {
    const queue = $('questionQueue'), current = queue.querySelector('[aria-current="step"]');
    if (!current || !queue.clientHeight) return;
    const viewport = queue.getBoundingClientRect(), item = current.getBoundingClientRect();
    if (item.top < viewport.top || item.bottom > viewport.top + queue.clientHeight) {
      // Scroll only the list: the prompt, editor and page keep their positions.
      queue.scrollTop += item.top - viewport.top - (queue.clientHeight - item.height) / 2;
    }
  }
  function queueEntries() {
    const entries = (ui.session?.ids || []).map((id, index) => ({ id, index }));
    if (apiMode() === 'exam' || ui.queueOrder === 'default') return entries;
    const wrong = ({ id }) => normalizeStatus(ui.answers[id]?.status) === 'wrong';
    if (ui.queueOrder === 'wrong-only') return entries.filter(wrong);
    return [...entries.filter(wrong), ...entries.filter(entry => !wrong(entry))];
  }
  function adjacentQuestionIndex(direction) {
    if (!ui.session) return -1;
    const entries = queueEntries();
    const position = entries.findIndex(entry => entry.index === ui.session.index);
    if (position >= 0) return entries[position + direction]?.index ?? -1;
    // The current question can leave the filtered list when its status changes.
    return (direction > 0
      ? entries.find(entry => entry.index > ui.session.index)
      : entries.slice().reverse().find(entry => entry.index < ui.session.index))?.index ?? -1;
  }
  function updateQueueNavigation() {
    $('previousQuestion').disabled = ui.busy || adjacentQuestionIndex(-1) < 0;
    $('nextQuestion').disabled = ui.busy || adjacentQuestionIndex(1) < 0;
  }
  function renderQueue({ followCurrent = false } = {}) {
    const queue = $('questionQueue'), previousScroll = queue.scrollTop;
    queue.innerHTML = '';
    if (!ui.session) return;
    const exam = apiMode() === 'exam';
    if (exam) ui.queueOrder = 'default';
    $('queueOrderControl').hidden = exam;
    $('answerWrong').parentElement.hidden = exam;
    $('queueOrder').value = ui.queueOrder;
    const entries = queueEntries();
    entries.forEach(({ id, index }) => {
      const q = ui.questions.get(id); if (!q) return;
      const answer = ui.answers[id] || {};
      const status = exam ? 'unattempted' : normalizeStatus(answer.status);
      const button = document.createElement('button'); button.type = 'button';
      button.className = `queue-item ${index === ui.session.index ? 'active' : ''} ${status}`;
      if (index === ui.session.index) button.setAttribute('aria-current', 'step');
      const functions = queueFunctionNames(q);
      const functionLine = functions.length ? `<span class="queue-functions">${functions.map(name => `<code>${escapeHTML(name)}</code>`).join(' · ')}</span>` : '';
      button.innerHTML = `<span class="queue-index">${status === 'complete' ? '✓' : status === 'wrong' ? '↻' : index + 1}</span><span class="queue-text">${escapeHTML(q.title)}${functionLine}<small>${escapeHTML(q.id)} · ${escapeHTML(categoryLabel(q.category))}${answer.bookmark ? ' · ★' : ''}</small></span>`;
      const grade = attemptGrade(id);
      if (grade) {
        const mark=document.createElement('span'); mark.className='exam-mark'; mark.dataset.verdict=grade.status;
        mark.textContent=gradeLabels[grade.status]; button.querySelector('.queue-text').append(mark);
      }
      button.addEventListener('click', () => { if (!isUnavailableDuringJob()) openQuestion(index).catch(error => toast(errorMessage(error))); });
      $('questionQueue').append(button);
    });
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'queue-empty'; empty.setAttribute('role', 'status');
      empty.textContent = '다시 풀기로 표시한 문제가 없습니다.';
      queue.append(empty);
    }
    const done = exam ? 0 : ui.session.ids.filter(id => normalizeStatus(ui.answers[id]?.status) === 'complete').length;
    $('queueCount').textContent = ui.queueOrder === 'wrong-only' ? `${entries.length} / ${ui.session.ids.length}문제` : `${ui.session.ids.length}문제`;
    $('sessionProgress').textContent = `${ui.session.index + 1} / ${ui.session.ids.length}문제${exam ? '' : ' · 완료 ' + done}`;
    $('sessionTitle').textContent = ui.session.mode === 'exam' ? `${ui.questions.get(ui.session.ids[0])?.round}회 모의고사` : modeLabel(ui.session.mode);
    $('examScore').hidden = !gradedExam();
    $('replayPrevious').hidden = ui.session.mode !== 'exam';
    if (gradedExam()) {
      $('replayTitle').textContent = '앞 문항의 실행 기록을 복원할까요?';
      $('replayDialog').querySelector('p').textContent = '현재 변수와 모델을 초기화하고 앞 문항에서 성공한 실행만 순서대로 복원합니다. 현재 문항부터의 실행 상태는 초기화되며 작성한 코드와 채점 기록은 유지됩니다. 학습과 파일 저장도 반복될 수 있습니다.';
    }
    $('replayPrevious').disabled = ui.busy || ui.session.index === 0;
    updateQueueNavigation();
    queue.scrollTop = previousScroll;
    if (followCurrent) requestAnimationFrame(scrollQueueToCurrent);
  }

  async function openQuestion(index) {
    if (!ui.session || index < 0 || index >= ui.session.ids.length || isUnavailableDuringJob()) return;
    if (!functionReferenceRequest) void fetchFunctionReference().catch(() => {});
    stopQuestionTimer();
    setBusy(true);
    captureEditor();
    try { await flushSave(); } catch { toast(CLOUD_RECORDS ? '계정 저장을 확인하지 못했습니다. 작성한 내용은 유지하며, 창을 닫기 전에 저장 연결을 확인해 주세요.' : '서버 저장에 실패했습니다. 이 브라우저에 작성 내용을 보관하고 있습니다.'); }
    ui.session.index = index;
    const id = currentId();
    const generation = ++ui.generation;
    ui.ready = false;
    ui.question = null;
    $('codeEditor').value = '';
    updateCodePosition(); updateCodeLineNumbers();
    for (const name of ['codeEditor', 'clearCodeButton', 'questionNote', 'answerWrong', 'answerComplete', 'hintButton', 'functionGuideButton', 'referenceButton', 'bookmarkButton']) $(name).disabled = true;
    $('questionPrompt').textContent = '문제를 불러오는 중…';
    closeReferenceCode(); $('hintPanel').hidden = true;
    $('previousCodePanel').hidden = true;
    $('previousCodeButton').disabled = true;
    $('previousCodeButton').hidden = true;
    $('outputPopupToggle').closest('label').hidden = apiMode() === 'exam';
    $('examScore').hidden = !gradedExam();
    $('answerWrong').parentElement.hidden = $('queueOrderControl').hidden = apiMode() === 'exam';
    showView('workspace');
    $('runButton').disabled = true;
    setRuntime('문제 불러오는 중', 'busy');
    markDirty();
    try {
      const original = ui.detailCache.get(id) || await api(`/question/${encodeURIComponent(id)}`);
      if (generation !== ui.generation) return;
      ui.detailCache.set(id, original);
      const q = questionWithPromptRevision(original);
      ui.question = q;
      renderQuestion(q); renderQueue({ followCurrent: true });
      if (isMixedPractice()) {
        ui.ready = knownPracticeQuestion();
        setRuntime(ui.ready ? '실행 준비 완료' : '실행 또는 변수 확인 시 준비');
        $('dataReadyLabel').textContent = ui.ready ? '준비 완료' : '실행 전';
      } else {
        await prepareQuestion();
      }
      setBusy(false);
    } catch (error) { setRuntime('문제를 불러오지 못함', 'error'); appendOutput({ type: 'error', text: errorMessage(error) }); setBusy(false); }
  }

  function renderQuestion(q) {
    const answer = answerFor(q.id);
    $('resetRuntimeButton').hidden = ui.session.mode !== 'practice';
    for (const name of ['codeEditor', 'clearCodeButton', 'questionNote', 'hintButton', 'functionGuideButton', 'referenceButton', 'bookmarkButton']) $(name).disabled = false;
    const position = ui.session.index + 1;
    setQuestionToolsOpen(false);
    let prompt = String(q.prompt || '');
    const footer = prompt.match(/(?:^|\r?\n)### 연습실 적용 기준[ \t]*\r?\n([\s\S]*)$/);
    if (footer) prompt = prompt.slice(0, footer.index).trim();
    prompt = prompt.replace(/^\s*(?:\*이탤릭체 텍스트\*)?#{1,6}\s*\d+\s*-\s*\d+[^\n]*(?:\n|$)/, '').trim();
    prompt = prompt.replace(/^[ \t]*(?:\*\*[ \t]*문제[ \t]*:[ \t]*\*\*|\*\*[ \t]*문제[ \t]*\*\*[ \t]*:|문제[ \t]*:)[ \t]*/gm, '').trim();
    prompt = prompt.replace(/^[ \t]*(?:\*\*[ \t]*문제[ \t]*\*\*|문제)[ \t]*\r?$/gm, '').trim();
    $('questionNumber').textContent = `${position}번 (${q.round}-${q.number}번)`;
    startQuestionTimer(q);
    $('questionPrompt').innerHTML = markdown(prompt);
    renderPromptRevision(q.prompt_revision);
    const correctionText = item => typeof item === 'string' ? item : item.message || JSON.stringify(item);
    const corrections = (q.corrections || []).map(correctionText);
    for (const line of (footer?.[1] || '').split(/\r?\n/)) {
      const text = line.replace(/^\s*-\s*/, '').trim();
      if (text && !corrections.includes(text)) corrections.push(text);
    }
    $('correctionsBox').hidden = !corrections.length;
    $('correctionsBox').open = false;
    $('correctionCount').textContent = `${corrections.length}건`;
    $('correctionList').innerHTML = corrections.map(item => `<li>${inlineMarkdown(item)}</li>`).join('');
    const reviewNotes = q.review_notes || [];
    $('reviewNotesBox').hidden = !reviewNotes.length;
    $('reviewNotesBox').open = false;
    $('reviewNotesList').innerHTML = reviewNotes.map(item => `<li>${inlineMarkdown(typeof item === 'string' ? item : item.message || JSON.stringify(item))}</li>`).join('');
    if (apiMode() === 'exam' && storage.get('railnote.aice.starter.answerMode.' + ui.session.session_id) === '1') {
      const initialized = 'railnote.aice.starter.answerMode.seeded.' + runtimeSessionId() + '.' + q.id;
      if (storage.get(initialized) !== '1') {
        if (!examCode(q.id)) examCode(q.id, formatReferenceCode(q.reference_code || ''));
        storage.set(initialized, '1');
      } else if (q.reference_code && examCode(q.id) === q.reference_code) {
        examCode(q.id, formatReferenceCode(q.reference_code));
      }
    }
    $('codeEditor').value = apiMode() === 'exam' ? examCode(q.id) : answer.code || '';
    if (gradedExam()) {
      const key=localKey(runtimeSessionId(),q.id);
      drafts.delete(key);
      examCode(q.id,$('codeEditor').value);
    }
    $('questionNote').value = answer.note || '';
    renderAnswerStatus(answer.status);
    $('hintPanel').hidden = true; closeReferenceCode();
    $('hintButton').textContent = '힌트 보기'; $('referenceButton').textContent = '해설코드';
    $('referenceButton').setAttribute('aria-expanded', 'false');
    ui.promptScrollBeforeReference = 0;
    $('hintPanel').innerHTML = markdown(q.hint || '문제에서 요구하는 입력 변수와 결과 변수부터 확인해 보세요. 한 번에 모두 작성하기보다 한 단계씩 실행하며 확인해 보세요.');
    renderReferenceCode(q);
    renderPreviousCode(q);
    $('dataBox').open = false;
    $('dataModeDescription').textContent = isMixedPractice() ? '실행이나 현재 변수 확인을 누르면 이 문항의 시작 데이터를 준비합니다.' : apiMode() === 'exam' ? '이 회차에서 직접 실행한 변수와 데이터를 사용합니다. 문항을 이동해도 이전 코드의 실행 결과를 유지합니다.' : '이 문제를 풀기 직전 상태까지 자동으로 준비합니다. 아래 파일은 문제의 작업 폴더에서 파일명으로 읽을 수 있습니다.';
    $('dataFiles').innerHTML = (q.files || []).map(file => `<span class="file-tag">${escapeHTML(typeof file === 'string' ? file : file.name)}</span>`).join('');
    $('setupList').textContent = apiMode() === 'exam' ? '' : (q.setup_ids?.length ? `준비에 사용한 선행 문항: ${q.setup_ids.join(', ')}` : '첫 단계 문항입니다. 데이터 읽기부터 직접 작성합니다.');
    $('dataReadyLabel').textContent = '준비 중';
    $('variablesList').textContent = isMixedPractice() ? '현재 변수 확인을 눌러 목록을 불러오세요.' : '준비가 끝나면 현재 변수를 확인할 수 있습니다.';
    updateQueueNavigation();
    $('questionProgress').textContent = `${position} / ${ui.session.ids.length}`;
    updateBookmark(); updateCodePosition(); updateCodeLineNumbers();
    renderOutputs(q.id);
    $('problemScroll').scrollTop = 0;
    $('questionTools').scrollTop = 0;
  }
  function renderPreviousCode(question) {
    const button = $('previousCodeButton');
    button.hidden = false;
    button.disabled = false;
    button.textContent = '이전코드';
    button.setAttribute('aria-expanded', 'false');
    $('previousCodePanel').hidden = true;
    const steps = (question.setup_steps || []).filter(step => step.id !== question.id && step.code?.trim());
    $('previousCodeSteps').innerHTML = steps.length ? steps.map(step => {
      const [round, number] = step.id.split('-');
      const title = ui.questions.get(step.id)?.title;
      return `<section class="previous-code-step"><h4>${escapeHTML(round)}회 ${escapeHTML(number)}번${title ? ` · ${escapeHTML(title)}` : ''}</h4><pre><code>${escapeHTML(formatReferenceCode(step.code))}</code></pre></section>`;
    }).join('') : `<p class="small-note">${question.setup_ids?.length ? '이 실행 환경에서 선행 코드를 가져오지 못했습니다.' : '이 문항 전에 실행할 코드는 없습니다.'}</p>`;
  }

  function toggleCodePanel(requestedPanel) {
    const panels = [
      ['previousCodePanel', 'previousCodeButton', '이전코드', '이전코드']
    ];
    const panel = $(requestedPanel), scroll = $('problemScroll');
    const opening = panel.hidden;
    if (panels.every(([id]) => $(id).hidden)) ui.promptScrollBeforeReference = scroll.scrollTop;
    for (const [id, buttonId, showLabel, hideLabel] of panels) {
      const active = opening && id === requestedPanel;
      $(id).hidden = !active;
      $(buttonId).textContent = active ? hideLabel : showLabel;
      $(buttonId).setAttribute('aria-expanded', String(active));
    }
    if (opening) scroll.scrollTop += panel.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
    else scroll.scrollTop = ui.promptScrollBeforeReference || 0;
  }

  function closeReferenceCode() {
    const dialog = $('referencePanel');
    if (dialog.open) dialog.close();
    $('referenceButton').setAttribute('aria-expanded', 'false');
  }
  function positionReferenceCode(left, top) {
    const dialog = $('referencePanel');
    const rect = dialog.getBoundingClientRect();
    const inset = 8;
    dialog.style.left = `${Math.max(inset, Math.min(left, window.innerWidth - rect.width - inset))}px`;
    dialog.style.top = `${Math.max(inset, Math.min(top, window.innerHeight - rect.height - inset))}px`;
  }
  function referenceSizeBounds() {
    const width = Math.max(1, window.innerWidth - 16), height = Math.max(1, window.innerHeight - 16);
    return {width, height, minWidth: Math.min(340, width), minHeight: Math.min(140, height)};
  }
  function fitReferenceCode() {
    const dialog = $('referencePanel'), bounds = referenceSizeBounds();
    if (referenceSize) {
      dialog.style.width = `${clamp(referenceSize.width, bounds.minWidth, bounds.width)}px`;
      dialog.style.height = `${clamp(referenceSize.height, bounds.minHeight, bounds.height)}px`;
      return;
    }
    const code = $('referenceCode'), style = getComputedStyle(code);
    const canvas = document.createElement('canvas').getContext('2d');
    if (canvas) canvas.font = style.font;
    const longestLine = Math.max(0, ...code.textContent.split('\n').map(line => {
      const text = line.replace(/\t/g, '    ');
      return canvas ? canvas.measureText(text).width : text.length * 8;
    }));
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 4;
    dialog.style.width = `${clamp(Math.ceil(longestLine + padding), bounds.minWidth, Math.min(1100, bounds.width))}px`;
    dialog.style.height = 'auto';
    const height = code.scrollHeight + $('referenceHeading').offsetHeight + 2;
    dialog.style.height = `${clamp(height, bounds.minHeight, bounds.height)}px`;
  }
  function rememberReferenceSize() {
    const dialog = $('referencePanel');
    referenceSize = {width: parseFloat(dialog.style.width), height: parseFloat(dialog.style.height)};
    storage.set(REFERENCE_SIZE_KEY, JSON.stringify(referenceSize));
  }
  function resizeReferenceCode(edges, rect, dx, dy) {
    const bounds = referenceSizeBounds();
    let {left, right, top, bottom} = rect;
    if (edges.includes('w')) left = clamp(left + dx, 8, right - bounds.minWidth);
    if (edges.includes('e')) right = clamp(right + dx, left + bounds.minWidth, window.innerWidth - 8);
    if (edges.includes('n')) top = clamp(top + dy, 8, bottom - bounds.minHeight);
    if (edges.includes('s')) bottom = clamp(bottom + dy, top + bounds.minHeight, window.innerHeight - 8);
    const style = $('referencePanel').style;
    style.left = `${left}px`; style.top = `${top}px`;
    style.width = `${right - left}px`; style.height = `${bottom - top}px`;
  }
  function toggleReferenceCode() {
    const dialog = $('referencePanel');
    if (dialog.open) { closeReferenceCode(); return; }
    if (!ui.question) return;
    dialog.show();
    fitReferenceCode();
    const rect = dialog.getBoundingClientRect();
    positionReferenceCode(dialog.style.left ? rect.left : (window.innerWidth - rect.width) / 2,
      dialog.style.top ? rect.top : (window.innerHeight - rect.height) / 2);
    $('referenceButton').setAttribute('aria-expanded', 'true');
  }
  function bindReferencePopup() {
    const dialog = $('referencePanel'), heading = $('referenceHeading');
    let drag = null, resize = null;
    heading.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.target.closest('button')) return;
      const rect = dialog.getBoundingClientRect();
      drag = {id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top};
      heading.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    heading.addEventListener('pointermove', event => {
      if (drag?.id === event.pointerId) positionReferenceCode(event.clientX - drag.x, event.clientY - drag.y);
    });
    const finish = event => {
      if (drag?.id !== event.pointerId) return;
      drag = null;
      if (heading.hasPointerCapture(event.pointerId)) heading.releasePointerCapture(event.pointerId);
    };
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) heading.addEventListener(name, finish);
    heading.addEventListener('keydown', event => {
      if (event.target !== heading || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const rect = dialog.getBoundingClientRect(), step = event.shiftKey ? 40 : 10;
      positionReferenceCode(rect.left + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0),
        rect.top + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0));
    });
    heading.addEventListener('dblclick', event => {
      if (event.target.closest('button')) return;
      referenceSize = null;
      storage.remove(REFERENCE_SIZE_KEY);
      fitReferenceCode();
      const rect = dialog.getBoundingClientRect();
      positionReferenceCode(rect.left, rect.top);
    });
    const finishResize = () => {
      if (!resize) return;
      const {handle, pointerId} = resize;
      resize = null;
      rememberReferenceSize();
      document.body.classList.remove('resizing-reference');
      document.body.style.removeProperty('--reference-resize-cursor');
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    };
    for (const handle of dialog.querySelectorAll('[data-reference-resize]')) {
      const edges = handle.dataset.referenceResize;
      handle.addEventListener('pointerdown', event => {
        if (event.button !== 0 || resize) return;
        event.preventDefault();
        resize = {handle, pointerId: event.pointerId, rect: dialog.getBoundingClientRect(), x: event.clientX, y: event.clientY};
        handle.setPointerCapture(event.pointerId);
        document.body.classList.add('resizing-reference');
        document.body.style.setProperty('--reference-resize-cursor', `${edges}-resize`);
      });
      handle.addEventListener('pointermove', event => {
        if (resize?.pointerId === event.pointerId) resizeReferenceCode(edges, resize.rect, event.clientX - resize.x, event.clientY - resize.y);
      });
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(name, finishResize);
      handle.addEventListener('keydown', event => {
        const horizontal = edges.includes('w') || edges.includes('e'), vertical = edges.includes('n') || edges.includes('s');
        if (!(horizontal && ['ArrowLeft', 'ArrowRight'].includes(event.key)) && !(vertical && ['ArrowUp', 'ArrowDown'].includes(event.key))) return;
        event.preventDefault();
        const step = event.shiftKey ? 40 : 10;
        resizeReferenceCode(edges, dialog.getBoundingClientRect(), event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0,
          event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0);
        rememberReferenceSize();
      });
    }
    window.addEventListener('blur', finishResize);
    window.addEventListener('resize', () => {
      finishResize();
      if (dialog.open) { fitReferenceCode(); const rect = dialog.getBoundingClientRect(); positionReferenceCode(rect.left, rect.top); }
    });
    $('closeReference').addEventListener('click', closeReferenceCode);
    dialog.addEventListener('close', () => {
      finishResize();
      $('referenceButton').setAttribute('aria-expanded', String(dialog.open));
    });
  }

  function renderAnswerStatus(status) {
    const normalized = apiMode() === 'exam' ? 'unattempted' : normalizeStatus(status);
    $('answerWrong').setAttribute('aria-pressed', String(normalized === 'wrong'));
    $('answerComplete').setAttribute('aria-pressed', String(normalized === 'complete'));
  }
  function toggleAnswerStatus(status) {
    if (apiMode() === 'exam') return;
    if (!ui.question || ui.question.id !== currentId() || ui.view !== 'workspace' || ui.recordRefreshPromise) return;
    if (ui.busy) return;
    // Changing a mark can reorder the queue or remove this question from it.
    const nextIndex = adjacentQuestionIndex(1);
    captureEditor();
    const wasResumable = hasResumableSession();
    const answer = answerFor(currentId());
    answer.status = normalizeStatus(answer.status) === status ? 'unattempted' : status;
    renderAnswerStatus(answer.status);
    markDirty(); renderQueue();
    if (wasResumable && !hasResumableSession()) toast('혼합 연습 묶음을 완료했습니다.');
    if (nextIndex >= 0) openQuestion(nextIndex).catch(error => toast(errorMessage(error)));
  }
  function updateBookmark() {
    const marked = !!ui.answers[currentId()]?.bookmark;
    $('bookmarkButton').textContent = marked ? '★ 주의 표시됨' : '☆ 주의 표시';
    $('bookmarkButton').setAttribute('aria-pressed', String(marked));
    $('bookmarkButton').setAttribute('aria-label', marked ? '주의 표시 해제' : '주의 표시 추가');
  }
  function updateCodePosition() {
    const editor = $('codeEditor');
    $('clearCodeButton').disabled = editor.disabled || !ui.question;
    const before = editor.value.slice(0, editor.selectionStart).split('\n');
    $('codePosition').textContent = `${before.length}행 · ${before[before.length - 1].length + 1}열`;
  }

  function updateCodeLineNumbers() {
    const editor = $('codeEditor');
    const gutter = $('lineNumbers');
    const lines = editor.value.split('\n');
    if (editor.clientWidth) {
      // Measure the visual height of each source line with the same wrapping as the textarea.
      const measure = $('codeWrapMeasure');
      const style = getComputedStyle(editor);
      const width = editor.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      measure.style.width = `${width}px`;
      const rows = lines.map(line => {
        const row = document.createElement('div');
        row.textContent = line || '\u00a0';
        return row;
      });
      measure.replaceChildren(...rows);
      const labels = rows.map((row, index) => {
        const label = document.createElement('span');
        label.textContent = index + 1;
        label.style.height = `${row.getBoundingClientRect().height}px`;
        return label;
      });
      gutter.replaceChildren(...labels);
    }
    gutter.scrollTop = editor.scrollTop;
  }

  function setBusy(busy) {
    ui.busy = busy;
    $('examScore').disabled = busy || !ui.question;
    $('answerWrong').disabled = $('answerComplete').disabled = busy || !ui.question;
    $('resetRuntimeButton').disabled = busy || !ui.question || !knownPracticeQuestion() || !!ui.recordRefreshPromise;
    $('refreshVariables').disabled = busy || !ui.question;
    $('runButton').disabled = busy || !ui.question || (!isMixedPractice() && !ui.ready);
    $('stopButton').disabled = !busy || (isMixedPractice() && !practiceAction);
    $('replayPrevious').disabled = busy || !ui.session?.index;
    updateQueueNavigation();
  }
  async function prepareQuestion() {
    if (!ui.session || !ui.question) return;
    ui.ready = false;
    preparedPractice = null;
    setRuntime('데이터 준비 중', 'busy');
    $('dataReadyLabel').textContent = '준비 중';
    try {
      const response = await post('/prepare', { question_id: currentId(), mode: apiMode(), session_id: runtimeSessionId(), ...(gradedExam()?{graded:true}:{}) });
      const kind = response.kind || 'prepare';
      if (kind !== 'prepare') setRuntime(kind === 'replay' ? '앞선 내 코드 복원 이어 확인 중' : '진행 중인 코드 실행 이어 확인 중', 'busy');
      let status = 'done';
      if (response.job_id) status = await followJob(response.job_id, kind === 'prepare');
      if (status === 'done') {
        ui.ready = true;
        setRuntime(kind === 'run' ? '실행 완료' : kind === 'replay' ? '내 코드로 상태 복원 완료' : '실행 준비 완료'); $('dataReadyLabel').textContent = '준비 완료';
        const data = await refreshVariables();
        if (ui.restoreWarning) { setRuntime('일부만 복원됨', 'error'); $('dataReadyLabel').textContent='복원 중단'; }
        if (isMixedPractice() && data?.ready && data.question_id === currentId()) {
          preparedPractice = { session: runtimeSessionId(), question: currentId() };
        }
        return kind === 'prepare' && ui.ready && (!isMixedPractice() || knownPracticeQuestion());
      } else {
        setRuntime(status === 'interrupted' ? '실행 중지됨' : kind === 'run' ? '실행 오류' : '데이터 준비 실패', 'error');
        $('dataReadyLabel').textContent = '준비 필요';
        if (kind === 'run') await refreshVariables();
        appendOutput({ type: 'status', text: isMixedPractice() ? '실행 또는 현재 변수 확인을 눌러 다시 시도하세요.' : '문항을 다시 열면 실행 환경을 다시 준비할 수 있습니다.' });
      }
    } catch (error) {
      setRuntime('데이터 준비 실패', 'error'); $('dataReadyLabel').textContent = '준비 필요';
      appendOutput({ type: 'error', text: errorMessage(error) });
    }
    return false;
  }

  async function ensurePracticeReady(action) {
    if (knownPracticeQuestion()) {
      const data = await refreshVariables();
      if (!data || action.cancelled) return false;
      if (ui.ready) return true;
    }
    if (action.cancelled) return false;
    return prepareQuestion();
  }

  async function checkCurrentVariables() {
    if (ui.busy || ui.recordRefreshPromise || !ui.question) return;
    if (!isMixedPractice()) return refreshVariables();
    const action = practiceAction = { cancelled: false };
    setBusy(true);
    try {
      if (await ensurePracticeReady(action) && !action.cancelled) setRuntime('실행 준비 완료');
    } finally {
      await action.interruptRequest;
      practiceAction = null;
      setBusy(false);
    }
  }

  async function resetPracticeState() {
    if (ui.busy || ui.recordRefreshPromise || !ui.question || !knownPracticeQuestion()) return;
    const action = practiceAction = { cancelled: false };
    preparedPractice = null;
    setBusy(true); ui.ready = false;
    captureEditor();
    clearOutputs();
    $('variablesList').replaceChildren();
    $('dataReadyLabel').textContent = '준비 중';
    setRuntime('문항 시작 상태로 초기화 중', 'busy');
    try {
      // Existing companions expose forced restart for exam mode. Restart the same
      // kernel there first, then switch to practice to rebuild this question's
      // original working files and prerequisite setup, without replaying answers.
      const response = await post('/prepare', { question_id: currentId(), mode: 'exam', session_id: runtimeSessionId(), reset: true });
      const status = response.job_id ? await followJob(response.job_id, true, true) : 'done';
      if (status !== 'done' || action.cancelled) {
        setRuntime(status === 'interrupted' || action.cancelled ? '초기화 중지됨' : '초기화 실패', 'error');
        $('dataReadyLabel').textContent = '준비 필요';
        return;
      }
      await prepareQuestion();
      if (knownPracticeQuestion() && !action.cancelled) toast('변수와 데이터를 문항 세팅 완료 직후로 되돌렸습니다.');
    } catch (error) {
      setRuntime('초기화 실패', 'error');
      $('dataReadyLabel').textContent = '준비 필요';
      appendOutput({ type: 'error', text: errorMessage(error) });
    } finally {
      await action.interruptRequest;
      practiceAction = null;
      setBusy(false);
    }
  }

  async function runCode() {
    if (ui.busy || ui.recordRefreshPromise || !ui.question || (!isMixedPractice() && !ui.ready)) return;
    const code = $('codeEditor').value;
    if (!code.trim()) { toast('실행할 코드를 작성해 주세요.'); $('codeEditor').focus(); return; }
    const action = isMixedPractice() ? (practiceAction = { cancelled: false }) : null;
    const request = { code, question_id: currentId(), session_id: runtimeSessionId(), mode: apiMode() };
    if (gradedExam()) {
      request.graded=true; attempt.runningCode=code;
      delete attempt.answers[currentId()];
      renderQueue();
    }
    setBusy(true); setRuntime('코드 저장 중', 'busy');
    captureEditor(); markDirty();
    try { await saveCode(); } catch { toast(CLOUD_RECORDS ? '계정 저장 연결을 확인해 주세요. 작성한 코드는 화면에 유지됩니다.' : '저장 연결을 확인해 주세요. 코드는 이 브라우저에도 보관됩니다.'); }
    clearOutputs();
    let status = 'error';
    let attemptedRun = false;
    try {
      if (action && (action.cancelled || !(await ensurePracticeReady(action)) || action.cancelled)) return;
      setRuntime('코드 실행 중', 'busy');
      attemptedRun = true;
      const response = await post('/run', request);
      status = response.job_id ? await followJob(response.job_id, false) : 'done';
      if (status === 'done') { setRuntime('실행 완료'); appendOutput({ type: 'status', text: '실행이 완료되었습니다. 문제의 요구 조건과 결과를 확인해 주세요.' }); }
      else setRuntime(status === 'interrupted' ? '실행 중지됨' : '실행 오류', 'error');
      await refreshVariables();
    } catch (error) {
      // Reconcile with the companion on the next explicit request if it rejected
      // the run (for example after a runtime restart or a change in another tab).
      if (action && error.status === 400) { preparedPractice = null; ui.ready = false; }
      setRuntime('실행 오류', 'error');
      appendOutput({ type: 'error', text: errorMessage(error) });
    }
    finally {
      await action?.interruptRequest;
      practiceAction = null;
      setBusy(false);
      if (attempt) delete attempt.runningCode;
      if(gradedExam()) void uploadNow(runtimeSessionId());
      if (attemptedRun && ui.view === 'workspace') showRunResult(status);
    }
  }

  async function followJob(jobId, preparation, silent = false) {
    let cursor = 0;
    let failures = 0;
    const activeJob = { id: jobId, resume: null };
    ui.restoreWarning = false;
    ui.activeJob = activeJob;
    if (practiceAction?.cancelled) interrupt();
    try { while (true) {
      let job;
      try {
        job = await api(`/jobs/${encodeURIComponent(jobId)}?after=${cursor}`, { timeout: 20000 });
        if (failures) setConnected(true);
        failures = 0;
      }
      catch (error) {
        if (error.status === 404) {
          ui.ready = false;
          appendOutput({ type: 'error', text: '실행 환경이 다시 시작되어 이전 실행을 찾을 수 없습니다. 시작 상태를 다시 준비해 주세요.' });
          return 'error';
        }
        if (++failures > 3) {
          setRuntime('실행 연결 확인 필요', 'error');
          $('connectionButton').classList.remove('connected');
          $('connectionLabel').textContent = '실행 연결 재확인';
          appendOutput({ type: 'status', text: '실행 결과 연결이 끊겼습니다. 코드가 계속 실행 중일 수 있어 새 실행과 문제 이동을 잠시 막았습니다. 상단의 실행 연결 재확인 또는 중지를 눌러 주세요.' });
          await new Promise(resolve => { activeJob.resume = resolve; });
          activeJob.resume = null;
          failures = 0;
        }
        setRuntime('실행 연결 다시 확인 중', 'busy');
        await new Promise(resolve => setTimeout(resolve, 1200)); continue;
      }
      for (const event of job.events || []) {
        if (event.type==='restore_warning') {
          ui.restoreWarning = true;
          appendOutput({type:'error',text:event.text});
          toast('일부 코드만 복원했습니다. 실행 결과에서 중단된 문항을 확인하세요.');
          continue;
        }
        if (event.type==='grade' && gradedExam()) recordGrade(event);
        if (event.type==='status' && gradedExam() && !preparation) setRuntime(event.text,'busy');
        if (!silent && preparation && event.type === 'status') setRuntime(event.text || '데이터 준비 중', 'busy');
        if (event.type === 'error' || (!silent && (!preparation || event.type === 'status'))) appendOutput(event);
      }
      cursor = job.cursor ?? cursor + (job.events?.length || 0);
      const status = ({ completed: 'done', success: 'done', failed: 'error', cancelled: 'interrupted' })[job.status] || job.status;
      if (['done', 'error', 'interrupted'].includes(status)) {
        if (job.error && !(job.events || []).some(e => e.type === 'error')) appendOutput({ type: 'error', text: job.error });
        return status;
      }
      await new Promise(resolve => setTimeout(resolve, preparation ? 650 : 400));
    } } finally { ui.activeJob = null; if (ui.connected) setConnected(true); }
  }
  async function interrupt() {
    if (!ui.busy || !ui.session || (isMixedPractice() && !practiceAction)) return;
    if (practiceAction) {
      practiceAction.cancelled = true;
      $('stopButton').disabled = true;
      setRuntime('중지 요청됨');
      if (ui.activeJob && !practiceAction.interruptRequest) {
        const job = ui.activeJob;
        const action = practiceAction;
        action.interruptRequest = post('/interrupt', { session_id: runtimeSessionId() })
          .then(() => job.resume?.()).catch(error => {
            toast(errorMessage(error));
            action.interruptRequest = null;
            if (ui.activeJob === job) $('stopButton').disabled = false;
          });
      }
      return;
    }
    $('stopButton').disabled = true;
    if (ui.replaying) ui.replayCancelled = true;
    setRuntime('중지 요청 중', 'busy');
    try { await post('/interrupt', { session_id: runtimeSessionId() }); ui.activeJob?.resume?.(); }
    catch (error) { toast(errorMessage(error)); $('stopButton').disabled = false; }
  }
  async function replayPrevious() {
    if (ui.busy || apiMode() !== 'exam' || !ui.session?.index) return;
    setBusy(true); ui.ready = false;
    captureEditor();
    clearOutputs(); setRuntime('앞선 내 코드 다시 실행 중', 'busy');
    try {
      await flushSave();
      let status;
      if (gradedExam()) {
        const prepared = await post('/prepare', { session_id:runtimeSessionId(), question_id:currentId(), mode:'exam', reset:true,graded:true });
        status=await followJob(prepared.job_id,true);
        queueExamUpload(runtimeSessionId());
      } else {
        const target = ui.question;
        const previous = ui.catalog.questions.filter(q => q.round === target.round && q.number < target.number).sort((a, b) => a.number - b.number).map(q => ({ id: q.id, code: examCode(q.id) })).filter(step => step.code.trim());
        if (!previous.length) throw new Error('이 회차에 저장된 앞선 내 코드가 없습니다. 첫 문항부터 작성해 주세요.');
        ui.replaying = true; ui.replayCancelled = false;
        const prepared = await post('/prepare', { session_id: runtimeSessionId(), question_id: currentId(), mode: 'exam', reset: true });
        status = prepared.job_id ? await followJob(prepared.job_id, true) : 'done';
        for (const step of previous) {
          if (status !== 'done' || ui.replayCancelled) break;
          appendOutput({ type: 'status', text: `저장된 내 답안 ${step.id} 실행 중` });
          const result = await post('/run', { session_id: runtimeSessionId(), question_id: currentId(), mode: 'exam', code: step.code });
          status = result.job_id ? await followJob(result.job_id, false) : 'done';
        }
        if (ui.replayCancelled) status = 'interrupted';
      }
      ui.ready = status === 'done';
      setRuntime(ui.ready ? '내 코드로 상태 복원 완료' : status === 'interrupted' ? '상태 복원 중지됨' : '앞선 코드 실행 오류', ui.ready ? '' : 'error');
      $('dataReadyLabel').textContent = ui.ready ? '복원 완료' : '복원 필요';
      if (!ui.ready) appendOutput({ type: 'status', text: '오류가 난 앞 문항의 코드를 수정한 뒤 다시 실행해 주세요. 참고 해설은 자동 실행하지 않습니다.' });
      await refreshVariables();
      ui.ready = status === 'done';
      $('dataReadyLabel').textContent = ui.ready ? '복원 완료' : '복원 필요';
      if (ui.restoreWarning) { setRuntime('일부만 복원됨', 'error'); $('dataReadyLabel').textContent='복원 중단'; }
    } catch (error) { setRuntime('앞선 코드 복원 실패', 'error'); appendOutput({ type: 'error', text: errorMessage(error) }); }
    finally { ui.replaying = false; setBusy(false); }
  }
  async function refreshVariables() {
    if (!ui.session) return;
    try {
      const data = await api(`/variables?session_id=${encodeURIComponent(runtimeSessionId())}`);
      if (isMixedPractice() && (!data.ready || data.question_id !== currentId())) {
        ui.ready = false;
        preparedPractice = null;
        $('dataReadyLabel').textContent = '준비 필요';
        $('variablesList').replaceChildren();
        return data;
      }
      if (typeof data.ready === 'boolean') {
        ui.ready = data.ready;
        $('dataReadyLabel').textContent = data.ready ? '준비 완료' : '준비 필요';
      }
      const variables = data.variables || [];
      $('variablesList').innerHTML = variables.length ? variables.map(v => `<div class="variable-row"><strong>${escapeHTML(v.name)}</strong><span>${escapeHTML(v.type)}${v.shape ? ` · ${escapeHTML(Array.isArray(v.shape) ? v.shape.join(' × ') : v.shape)}` : ''}</span>${v.preview !== undefined ? `<pre>${escapeHTML(typeof v.preview === 'string' ? v.preview : JSON.stringify(v.preview))}</pre>` : ''}</div>`).join('') : '<p class="small-note">아직 만들어진 변수가 없습니다. 데이터를 읽거나 코드를 실행해 보세요.</p>';
      if (Array.isArray(data.files) && data.files.length) $('dataFiles').innerHTML = data.files.map(file => `<span class="file-tag">${escapeHTML(typeof file === 'string' ? file : file.name)}</span>`).join('');
      return data;
    } catch (error) {
      $('variablesList').textContent = `변수를 확인하지 못했습니다. ${errorMessage(error)}`;
      if (isMixedPractice()) {
        ui.ready = false;
        $('dataReadyLabel').textContent = '확인 필요';
        setRuntime('변수 확인 실패 · 다시 시도하세요', 'error');
      }
    }
  }

  function renderOutputs(id) {
    $('outputArea').innerHTML = '';
    const events = ui.outputs.get(id) || [];
    if (!events.length) $('outputArea').innerHTML = '<div class="output-empty"><span class="output-symbol" aria-hidden="true">{ }</span><p>코드를 실행하면 표와 그래프,<br>출력 결과가 여기에 나타납니다.</p></div>';
    else events.forEach(event => { if (event.type!=='grade'||attemptGrade(id)) drawOutput(event); });
  }
  function clearOutputs() { if (currentId()) ui.outputs.set(currentId(), []); renderOutputs(currentId()); }
  function appendOutput(event) {
    const id = currentId(); if (!id) return;
    if (!ui.outputs.has(id)) ui.outputs.set(id, []);
    const events = ui.outputs.get(id);
    // Limit retained console lines so a long training log cannot freeze the page.
    if (events.length > 1500) { events.splice(0, 500); renderOutputs(id); }
    events.push(event); drawOutput(event);
  }
  function showRunResult(status) {
    if (apiMode() === 'exam' || !$('outputPopupToggle').checked) return;
    const dialog = $('runResultDialog'), area = $('runResultContent');
    $('runResultTitle').textContent = status === 'interrupted' ? '실행 중지됨' : status === 'error' ? '실행 오류' : '실행 결과';
    area.replaceChildren();
    for (const event of ui.outputs.get(currentId()) || []) {
      if (event.type !== 'status') drawOutput(event, area);
    }
    area.classList.toggle('multiple-graphs', area.querySelectorAll('.output-image').length > 1);
    if (!area.textContent.trim() && !area.querySelector('.output-image, .output-table')) return;
    if (!dialog.open) dialog.showModal();
    area.scrollTop = 0;
  }
  function drawOutput(event, area = $('outputArea')) {
    area.querySelector('.output-empty')?.remove();
    const popup = area.id === 'runResultContent';
    const atBottom = !popup && area.scrollHeight - area.scrollTop - area.clientHeight < 100;
    if (event.type === 'grade') { drawGrade(event,area); return; }
    if (event.type === 'display' || event.type === 'execute_result' || event.type === 'display_data') {
      const image = event.image || event.data?.['image/png'];
      const html = event.html || event.data?.['text/html'];
      const text = event.text || event.data?.['text/plain'];
      if (image) {
        const source = String(image).startsWith('data:image/') ? String(image) : `data:image/png;base64,${image}`;
        if (/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/.test(source)) {
          const img = document.createElement('img'); img.src = source; img.alt = 'Python 실행으로 생성한 그래프'; img.className = 'output-image'; area.append(img);
        }
      } else if (html && String(html).trim()) {
        const frame = document.createElement('iframe');
        frame.className = 'output-table'; frame.title = 'Python 데이터 출력'; frame.setAttribute('sandbox', 'allow-same-origin');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        // Parent-side listeners keep F11/Escape working after a table is clicked.
        // Scripts remain forbidden by both the sandbox and the explicit CSP.
        frame.addEventListener('load', () => {
          try {
            const content = frame.contentDocument;
            content?.addEventListener('keydown', handleFocusKey, true);
            if (popup && content?.body) {
              const fit = () => { frame.style.height = `${Math.ceil(content.body.getBoundingClientRect().height) + 20}px`; };
              fit();
              for (const image of content.images) {
                if (!image.complete) image.addEventListener('load', fit, {once: true});
              }
            }
          } catch { /* Ignore navigation to an inaccessible origin. */ }
        });
        frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="dark"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data:"><style>html{color-scheme:dark;scrollbar-width:thin;scrollbar-color:#4d5b79 transparent}body{font:14px/1.5 'Segoe UI','Malgun Gothic',sans-serif;color:#dce3ed;background:#191d24;margin:8px}table{border-collapse:collapse;white-space:nowrap;color:inherit;background:#191d24}th,td{border-bottom:1px solid #343d4a;padding:7px 10px;text-align:right}th{background:#263140;color:#d5e8f7}tbody tr:nth-child(even){background:#1f2630}pre{white-space:pre-wrap;color:#dce3ed}a{color:#68caff}img{max-width:100%}</style></head><body>${String(html)}</body></html>`;
        area.append(frame);
      } else if (text != null) { const pre = document.createElement('pre'); pre.className = 'output-stream'; pre.textContent = Array.isArray(text) ? text.join('') : String(text); area.append(pre); }
    } else if (event.type === 'error') {
      const pre = document.createElement('pre'); pre.className = 'output-error';
      pre.textContent = String(event.text || event.error || event.traceback?.join('\n') || '실행 오류가 발생했습니다.').replace(/\x1b\[[0-9;]*m/g, ''); area.append(pre);
    } else if (event.type === 'status') {
      const el = document.createElement('div'); el.className = 'output-status'; el.textContent = event.text || ''; area.append(el);
    } else if (event.text != null) {
      const text = String(event.text).replace(/\x1b\[[0-9;]*m/g, '').replace(/\r/g, '\n');
      const last = area.lastElementChild;
      if (last?.classList.contains('output-stream') && last.textContent.length < 50000) last.textContent += text;
      else { const pre = document.createElement('pre'); pre.className = 'output-stream'; pre.textContent = text; area.append(pre); }
    }
    if (atBottom && !area.querySelector('.exam-feedback')) area.scrollTop = area.scrollHeight;
  }

  async function showBuilder({returnToSelection = false} = {}) {
    if (isUnavailableDuringJob()) return;
    if (!ui.connected) { showView('connection'); return; }
    const mode = ui.session?.mode;
    captureEditor();
    if(gradedExam() && attempt && !attempt.report) await flushExam().then(()=>uploadNow()).catch(showExamError);
    try { if (CLOUD_RECORDS) await refreshAccountRecords(); else await flushSave(); }
    catch (error) { toast(`최신 학습 기록을 불러오지 못했습니다. ${errorMessage(error)}`); }
    if (returnToSelection && mode) ui.builderMode = mode;
    renderBuilder(); renderRecordNotices(); showView('builder', {openSidebar: returnToSelection});
  }
  async function showConnection() {
    if (isUnavailableDuringJob()) return;
    captureEditor();
    try { await flushSave(); } catch { /* The local draft stays intact. */ }
    showView('connection');
    setNotice(ui.connected ? '이 PC의 실행 환경에 연결되어 있습니다. 다른 PC에서 사용할 때는 해당 PC에도 설치와 연결이 필요합니다.' : '실행 환경을 켜고 연결을 확인해 주세요.');
  }
  async function resume() {
    if (isUnavailableDuringJob()) return;
    if (CLOUD_RECORDS) await refreshAccountRecords();
    if (!hasResumableSession()) { toast('이어 풀 연습이 없습니다. 새 연습을 골라 주세요.'); await showBuilder(); return; }
    if (apiMode()==='exam' && !(await enterExam())) return;
    await openQuestion(ui.session.index || 0);
  }
  function setQuestionToolsOpen(open) {
    $('questionTools').hidden = !open;
    $('questionToolsToggle').setAttribute('aria-expanded', String(open));
  }

  const FUNCTION_LIBRARIES = new Map(Object.entries({
    'Python 내장': 'print len round min max range int',
    pandas: 'read_csv read_json merge concat head info drop dropna fillna isnull isna sum copy astype get_dummies map replace to_datetime set_index groupby value_counts corr mean median mode tolist total_seconds',
    NumPy: 'flatten array sqrt log1p',
    'scikit-learn': 'train_test_split StandardScaler RobustScaler MinMaxScaler fit_transform transform fit_predict LabelEncoder PCA KMeans DBSCAN AgglomerativeClustering LinearRegression Ridge Lasso ElasticNet LogisticRegression DecisionTreeRegressor DecisionTreeClassifier RandomForestRegressor GradientBoostingRegressor GradientBoostingClassifier SVR SVC KNeighborsRegressor BaggingClassifier VotingClassifier mean_absolute_error mean_squared_error r2_score accuracy_score f1_score confusion_matrix classification_report',
    XGBoost: 'XGBRegressor',
    'TensorFlow / Keras': 'Sequential Dense Dropout BatchNormalization compile EarlyStopping ModelCheckpoint ReduceLROnPlateau Precision Recall set_seed',
    seaborn: 'countplot histplot jointplot scatterplot pairplot heatmap',
    Matplotlib: 'figure subplot plot title suptitle xlabel ylabel xticks legend grid tight_layout show'
  }).flatMap(([library, methods]) => methods.split(' ').map(method => [`${method}()`, library])));

  function functionLibrary(name, reference) {
    if (name === 'sum()' && /\.explained_variance_ratio_\.sum\s*\(/.test(reference)) return 'NumPy';
    if (name !== 'fit()' && name !== 'predict()') return FUNCTION_LIBRARIES.get(name);
    const methods = new RegExp(`\\b([A-Za-z_]\\w*)\\.${name.slice(0, -2)}\\s*\\(`, 'g');
    const libraries = new Set();
    // These receivers are the model variables used by the practice solutions,
    // including predictors trained in an earlier question in the same round.
    for (const [, model] of reference.matchAll(methods)) {
      if (model === 'xgb_model') libraries.add('XGBoost');
      else if (['model', 'dl_model', 'model_reg', 'model_clf'].includes(model)) libraries.add('TensorFlow / Keras');
      else libraries.add('scikit-learn');
    }
    return [...libraries].join(' · ');
  }

  function showFunctionGuide() {
    if (!ui.question) return;
    const { function_guide: guide, reference_code: reference = '' } = ui.question;
    $('functionGuideContent').innerHTML = Array.isArray(guide)
      ? guide.map(({ name, usage, description, options }) => `
        <section class="function-guide-entry">
          <h3><code>${escapeHTML(name)}</code> <span class="small-note">· ${escapeHTML(functionLibrary(name, reference) || '라이브러리 미확인')}</span></h3>
          <p>${escapeHTML(description)}</p>
          <p><code>${escapeHTML(usage)}</code></p>
          ${options.length ? `<dl>${options.map(([key, text]) => `<dt><code>${escapeHTML(key)}</code></dt><dd>${escapeHTML(text)}</dd>`).join('')}</dl>` : ''}
        </section>`).join('') || '<p>이 해설은 함수 호출 없이 Python 식으로 풉니다.</p>'
      : '<p>핵심함수 설명과 해설 주석을 보려면 README의 실행 방법을 설치한 뒤 다시 연결해 주세요.</p>';
    $('functionGuideDialog').showModal();
  }

  // Only group at unindented statement boundaries. Keep indented bodies and
  // comments with their own statements, and leave all code text intact.
  function referenceStage(line, previous) {
    if (/^(?:from|import)\s/.test(line)) return 'imports';
    if (/\b(?:read_csv|read_json|merge|concat)\s*\(/.test(line)) return 'load';
    if (/^(?:plt|sns)\./.test(line)) return 'chart';
    if (/\b(?:EarlyStopping|ModelCheckpoint|ReduceLROnPlateau)\s*\(/.test(line) || /^checkpoint_filepath\s*=/.test(line)) return 'callbacks';
    if (/\.fit\s*\(/.test(line)) return 'training';
    if (/\.compile\s*\(/.test(line)) return 'compile';
    if (/\b(?:Sequential|Dense)\s*\(/.test(line)) return 'model';
    if (/\.predict\s*\(/.test(line)) return 'prediction';
    if (/\b(?:mean_absolute_error|mean_squared_error|r2_score|f1_score|accuracy_score|classification_report|confusion_matrix)\s*\(/.test(line)) return 'evaluation';
    if (/^(?:print|if|for)\b/.test(line)) return previous === 'imports' ? 'work' : previous;
    if (/\b(?:train_test_split|fit_transform|transform|StandardScaler|MinMaxScaler|RobustScaler)\s*\(/.test(line)) return 'preprocessing';
    if (/^[\w_]+\s*=\s*[A-Z][\w.]*\(/.test(line)) return 'model';
    return previous === 'imports' || previous === 'chart' ? 'work' : previous || 'work';
  }

  function formatReferenceCode(code) {
    code = ui.referenceLayouts?.get(code.trimEnd()) || code;
    let previous = '';
    let pending = [];
    const output = [];
    for (const line of code.trimEnd().split('\n')) {
      if (line.trimStart().startsWith('#')) { pending.push(line); continue; }
      if (/^\w/.test(line)) {
        const stage = referenceStage(line, previous);
        const startsFigure = /^plt\.figure\s*\(/.test(line);
        if (previous && (stage !== previous || startsFigure) && output.at(-1) !== '') output.push('');
        previous = stage;
      }
      output.push(...pending, line);
      pending = [];
    }
    return [...output, ...pending].join('\n');
  }

  function renderReferenceCode(question, interpret = false) {
    const button = $('interpretReference');
    button.disabled = !question.annotated_reference_code;
    button.setAttribute('aria-pressed', String(interpret && !button.disabled));
    button.title = button.disabled ? '해석을 보려면 최신 Windows 실행 환경이 필요합니다.' : '';
    const code = interpret && !button.disabled ? question.annotated_reference_code : question.reference_code;
    const reference = $('referenceCode');
    const formatted = code ? formatReferenceCode(code) : '이 문항의 참고 해설은 아직 준비되지 않았습니다.';
    const lines = formatted.split(/(?<=\n)/).map(line => {
      if (!line.trimStart().startsWith('#')) return document.createTextNode(line);
      const comment = document.createElement('span');
      comment.className = 'reference-comment';
      comment.textContent = line;
      return comment;
    });
    reference.replaceChildren(...lines);
    if ($('referencePanel').open && !referenceSize) {
      fitReferenceCode();
      const rect = $('referencePanel').getBoundingClientRect();
      positionReferenceCode(rect.left, rect.top);
    }
  }

  async function copyReference() {
    const code = $('referenceCode').textContent;
    if (!ui.question?.reference_code) return;
    try { await navigator.clipboard.writeText(code); toast('해설 코드를 복사했습니다.'); }
    catch {
      const range = document.createRange(); range.selectNodeContents($('referenceCode'));
      const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
      toast('해설 코드를 선택했습니다. Ctrl+C로 복사해 주세요.');
    }
  }

  async function copyPromptCode(event) {
    const code = event.target.closest('code');
    if (!code || !$('questionPrompt').contains(code)) return;
    const text = code.textContent.trim();
    if (!text) return;
    event.preventDefault();
    // Select only the code's text so browser word selection cannot include the
    // adjacent space. Keep internal spaces and punctuation in Python expressions.
    const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
    let node, first, last;
    while ((node = walker.nextNode())) {
      if (node.data.trim()) { first ||= node; last = node; }
    }
    const range = document.createRange();
    range.setStart(first, first.data.search(/\S/));
    range.setEnd(last, last.data.trimEnd().length);
    const selection = getSelection();
    selection.removeAllRanges(); selection.addRange(range);
    await copySelectedCode(text);
  }

  async function copySelectedCode(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('코드를 복사했습니다.');
    } catch {
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { /* Manual copy remains available. */ }
      toast(copied ? '코드를 복사했습니다.' : '코드를 선택했습니다. Ctrl+C로 복사하세요.');
    }
  }

  function trimDoubleClickSelection(event) {
    if (event.defaultPrevented) return;
    const input = event.target.closest('input, textarea');
    if (input) {
      const start = input.selectionStart, end = input.selectionEnd;
      if (start === null || end === null) return;
      const selected = input.value.slice(start, end), text = selected.trim();
      if (text) {
        const offset = selected.length - selected.trimStart().length;
        input.setSelectionRange(start + offset, start + offset + text.length);
      }
      return;
    }
    const selection = getSelection();
    if (!selection.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0), selected = range.toString(), text = selected.trim();
    if (!text) return;
    if (text !== selected) {
      const root = range.commonAncestorContainer;
      const prefix = document.createRange();
      prefix.selectNodeContents(root);
      prefix.setEnd(range.startContainer, range.startOffset);
      const start = prefix.toString().length + selected.length - selected.trimStart().length;
      const end = start + text.length;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode();
      let offset = 0, started = false;
      while (node) {
        if (!started && start <= offset + node.length) {
          range.setStart(node, start - offset); started = true;
        }
        if (end <= offset + node.length) { range.setEnd(node, end - offset); break; }
        offset += node.length;
        node = walker.nextNode();
      }
      selection.removeAllRanges(); selection.addRange(range);
    }
    const panel = event.target.closest('#referenceCode, .previous-code-step pre');
    if (panel && panel.contains(range.startContainer) && panel.contains(range.endContainer)) {
      void copySelectedCode(text);
    }
  }

  function clearCode() {
    const editor = $('codeEditor');
    if ($('clearCodeButton').disabled || editor.disabled || !ui.question) return;
    if (!editor.value) { startQuestionTimer(ui.question); return; }
    editor.focus();
    editor.select();
    // Use the browser's editing history so Ctrl+Z can restore the selection.
    document.execCommand?.('delete');
    if (editor.value) {
      editor.setRangeText('', 0, editor.value.length, 'start');
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }
    startQuestionTimer(ui.question);
  }

  function editIndent(event) {
    const editor = $('codeEditor');
    if (event.key === 'Tab') {
      event.preventDefault();
      const start = editor.selectionStart, end = editor.selectionEnd;
      if (start === end && !event.shiftKey) editor.setRangeText('    ', start, end, 'end');
      else {
        const lineStart = editor.value.lastIndexOf('\n', start - 1) + 1;
        const selected = editor.value.slice(lineStart, end);
        const lines = selected.split('\n');
        const transformed = lines.map(line => event.shiftKey ? line.replace(/^( {1,4}|\t)/, '') : `    ${line}`).join('\n');
        editor.setRangeText(transformed, lineStart, end, 'select');
      }
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); runCode(); }
    else if (event.key === 'Enter') {
      event.preventDefault();
      const start = editor.selectionStart, end = editor.selectionEnd;
      const line = editor.value.slice(editor.value.lastIndexOf('\n', start - 1) + 1, start);
      const indent = line.match(/^\s*/)?.[0] || '';
      editor.setRangeText(`\n${indent}${line.trimEnd().endsWith(':') ? '    ' : ''}`, start, end, 'end');
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  async function parentNavigate(view) {
    if (view === 'help') return showConnection();
    if (!ui.connected) { ui.pendingParentView = view; showView('connection'); return; }
    if (view === 'resume') return resume();
    if (view === 'practice-builder') return showBuilder({returnToSelection: true});
    if (view === 'wrong') { if (isUnavailableDuringJob()) return; await showBuilder(); setBuilderMode('review'); return; }
    return showBuilder();
  }
  function notifyParent(message) {
    if (window.parent !== window) window.parent.postMessage(message, location.origin);
  }

  function bindEvents() {
    bindExam();
    $('outputPopupToggle').checked = storage.get(OUTPUT_POPUP_KEY) !== 'false';
    $('outputPopupToggle').addEventListener('change', event => {
      storage.set(OUTPUT_POPUP_KEY, String(event.target.checked));
    });
    $('questionPrompt').addEventListener('dblclick', copyPromptCode);
    document.addEventListener('dblclick', trimDoubleClickSelection);
    $('resetRuntimeButton').addEventListener('click', resetPracticeState);
    $('openBookButton').addEventListener('click', showOpenBook);
    $('questionTimer').addEventListener('click', resetQuestionTimer);
    $('questionTimer').addEventListener('animationend', event => { if (event.animationName === 'aice-timer-flash') $('questionTimer').classList.remove('timer-flash'); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { tickQuestionTimer(); updateWorkspaceClock(); } });
    if (EMBEDDED) window.RailnoteAiceDismissOverlay = dismissWorkspaceOverlay;
    window.addEventListener('keydown', handleFocusKey, true);
    window.addEventListener('keydown', event => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      saveCode().catch(error => toast(errorMessage(error)));
    });
    document.addEventListener('fullscreenchange', () => {
      if (!EMBEDDED && !document.fullscreenElement && ownsFullscreen) {
        ownsFullscreen = false;
        navigator.keyboard?.unlock?.();
        setFocusMode(false);
      }
    });
    $('exitFocusButton').addEventListener('click', exitFocusMode);
    $('startEnvironment').addEventListener('click', () => {
      // Let the original link launch the registered application with user activation.
      setTimeout(() => { if (ui.view === 'connection') void connect({ starting: true }); }, 500);
    });
    $('checkConnection').addEventListener('click', connect);
    $('retryCloudRecords').addEventListener('click', connect);
    $('importLegacyRecords').addEventListener('click', importLegacyRecords);
    $('dismissLegacyImport').addEventListener('click', () => { storage.set(LEGACY_OFFER_KEY, 'dismissed'); renderRecordNotices(); });
    $('refreshRecords').addEventListener('click', () => showBuilder().catch(error => toast(errorMessage(error))));
    $('downloadDraftBackup').addEventListener('click', () => {
      const value = storage.get(CONFLICT_KEY); if (!value) return;
      const url = URL.createObjectURL(new Blob([value], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'AICE_미저장_변경_확인.json';
      document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
    $('downloadCloudConflicts').addEventListener('click', async () => {
      try {
        const conflicts = await records().getConflicts();
        if (!Array.isArray(conflicts) || !conflicts.length) { ui.cloudConflictCount = 0; renderRecordNotices(); toast('보관된 충돌 기록이 없습니다.'); return; }
        const url = URL.createObjectURL(new Blob([JSON.stringify(conflicts, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = 'AICE_동기화_충돌_기록.json';
        document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      } catch (error) { toast(`충돌 기록을 내려받지 못했습니다. ${errorMessage(error)}`); }
    });
    if (CLOUD_RECORDS) $('recordStorageDescription').textContent = '코드는 이 PC에서 실행하고, 답안·메모·풀이 순서는 레일노트 계정에 저장합니다. 다른 PC에서는 같은 계정으로 로그인한 뒤 실행 환경을 연결하세요.';
    $('pairButton').addEventListener('click', pair);
    $('pairCode').addEventListener('input', () => { $('pairCode').value = $('pairCode').value.replace(/\D/g, '').slice(0, 6); });
    $('pairCode').addEventListener('keydown', e => { if (e.key === 'Enter') pair(); });
    $('openPairPage').href = `${API_BASE.replace(/\/api$/, '')}/pair`;
    $('connectionButton').addEventListener('click', () => {
      if (ui.activeJob?.resume) { setRuntime('실행 연결 다시 확인 중', 'busy'); ui.activeJob.resume(); }
      else showConnection();
    });
    $('homeButton').addEventListener('click', showBuilder);
    $('resumeButton').addEventListener('click', () => resume().catch(error => toast(errorMessage(error))));
    $('startButton').addEventListener('click', () => startSet().catch(error => toast(errorMessage(error))));
    document.querySelectorAll('[data-builder-mode]').forEach(button => button.addEventListener('click', () => setBuilderMode(button.dataset.builderMode)));
    $('seabornReference').addEventListener('click', async event => {
      const preview = event.target.closest('.seaborn-preview');
      if (preview) {
        const image = preview.querySelector('img');
        const enlarged = $('seabornDialogImage');
        enlarged.src = image.src;
        enlarged.alt = image.alt;
        $('seabornDialogTitle').textContent = preview.getAttribute('aria-label').replace(' 그래프 확대', '');
        $('seabornDialog').showModal();
      }
      const copy = event.target.closest('[data-seaborn-copy]');
      if (copy) {
        const code = copy.closest('.seaborn-code').querySelector('code').textContent;
        try { await navigator.clipboard.writeText(code); toast('예문 코드를 복사했습니다.'); }
        catch { toast('코드를 복사하지 못했습니다. 코드를 선택해 복사해 주세요.'); }
      }
    });
    $('functionSearch').addEventListener('input', renderFunctionReference);
    $('retryFunctionReference').addEventListener('click', loadFunctionReference);
    $('selectAllCategories').addEventListener('click', () => {
      const boxes = [...$('categoryGrid').querySelectorAll('input[type=checkbox]:not(:disabled)')];
      const select = boxes.some(box => !box.checked);
      boxes.forEach(box => { box.checked = select; box.dispatchEvent(new Event('change')); });
    });
    $('reviewMark').addEventListener('change', renderReviewList);
    $('reviewCategory').addEventListener('change', renderReviewList);
    $('reviewList').addEventListener('change', event => {
      const input = event.target.closest('[data-review-id]');
      if (!input) return;
      if (input.checked) excludedReviewIds.delete(input.dataset.reviewId);
      else excludedReviewIds.add(input.dataset.reviewId);
      updateSelection();
    });
    $('toggleReviewSelection').addEventListener('click', () => {
      const inputs = [...$('reviewList').querySelectorAll('[data-review-id]')];
      const select = inputs.some(input => !input.checked);
      for (const input of inputs) {
        input.checked = select;
        if (select) excludedReviewIds.delete(input.dataset.reviewId);
        else excludedReviewIds.add(input.dataset.reviewId);
      }
      updateSelection();
    });
    $('reviewList').addEventListener('click', event => {
      const button = event.target.closest('[data-review-open]');
      if (button) startSet(button.dataset.reviewOpen).catch(error => toast(errorMessage(error)));
    });
    $('queueOrder').addEventListener('change', event => {
      ui.queueOrder = event.target.value;
      renderQueue();
      $('questionQueue').scrollTop = 0;
    });
    $('previousQuestion').addEventListener('click', () => openQuestion(adjacentQuestionIndex(-1)).catch(error => toast(errorMessage(error))));
    $('nextQuestion').addEventListener('click', () => openQuestion(adjacentQuestionIndex(1)).catch(error => toast(errorMessage(error))));
    $('bookmarkButton').addEventListener('click', () => { if (!currentId()) return; const answer = answerFor(currentId()); answer.bookmark = !answer.bookmark; updateBookmark(); renderQueue(); markDirty(); });
    $('answerWrong').addEventListener('click', () => toggleAnswerStatus('wrong'));
    $('answerComplete').addEventListener('click', () => toggleAnswerStatus('complete'));
    $('questionNote').addEventListener('input', () => { captureEditor(); markDirty(); });
    $('codeEditor').addEventListener('input', codeChanged);
    $('clearCodeButton').addEventListener('click', clearCode);
    $('codeEditor').addEventListener('keydown', editIndent);
    ['click', 'keyup', 'select'].forEach(name => $('codeEditor').addEventListener(name, updateCodePosition));
    $('codeEditor').addEventListener('scroll', () => { $('lineNumbers').scrollTop = $('codeEditor').scrollTop; });
    if (typeof ResizeObserver === 'function') {
      const editor = $('codeEditor');
      const observer = new ResizeObserver(() => {
        if (editor.wrap === 'soft') updateCodeLineNumbers();
      });
      observer.observe(editor);
    }
    $('hintButton').addEventListener('click', () => {
      $('hintPanel').hidden = !$('hintPanel').hidden; $('hintButton').textContent = $('hintPanel').hidden ? '힌트 보기' : '힌트 닫기';
      if (!$('hintPanel').hidden && currentId() && !answerFor(currentId()).hintUsed) { answerFor(currentId()).hintUsed = true; markDirty(); }
    });
    $('questionToolsToggle').addEventListener('click', () => setQuestionToolsOpen($('questionTools').hidden));
    $('functionGuideButton').addEventListener('click', showFunctionGuide);
    $('referenceButton').addEventListener('click', toggleReferenceCode);
    bindReferencePopup();
    $('previousCodeButton').addEventListener('click', () => toggleCodePanel('previousCodePanel'));
    $('interpretReference').addEventListener('click', event => {
      if (ui.question) renderReferenceCode(ui.question, event.currentTarget.getAttribute('aria-pressed') !== 'true');
    });
    $('copyReference').addEventListener('click', copyReference);
    $('runButton').addEventListener('click', runCode); $('stopButton').addEventListener('click', interrupt);
    $('runResultDialog').addEventListener('close', () => {
      if (!$('runResultDialog').open) $('runResultContent').replaceChildren();
    });
    $('refreshVariables').addEventListener('click', checkCurrentVariables);
    $('clearOutput').addEventListener('click', clearOutputs);
    $('replayPrevious').addEventListener('click', () => {
      if (ui.busy || !ui.session?.index) return;
      $('replayDialog').returnValue = '';
      $('replayDialog').showModal();
    });
    $('replayDialog').addEventListener('close', () => {
      if ($('replayDialog').returnValue === 'replay') replayPrevious();
    });
    $('returnToSelection').addEventListener('click', () => showBuilder({returnToSelection: true}).catch(error => toast(errorMessage(error))));
    $('toggleWorkspaceToolbar').addEventListener('click', () => {
      toolbarCollapsed = !toolbarCollapsed;
      updateWorkspaceControls();
      scheduleLayout();
    });
    narrowQueue.addEventListener('change', updateQueueButton);
    $('toggleQueue').addEventListener('click', () => {
      const grid = $('workspaceGrid');
      if (narrowQueue.matches) { grid.classList.toggle('queue-open'); grid.classList.remove('queue-hidden'); }
      else { grid.classList.toggle('queue-hidden'); grid.classList.remove('queue-open'); }
      const open = updateQueueButton();
      scheduleLayout();
      if (open) requestAnimationFrame(scrollQueueToCurrent);
    });
    window.addEventListener('message', async event => {
      if (event.source !== window.parent || event.origin !== location.origin || !event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'railnote-aice:navigate') {
        try { await parentNavigate(event.data.view); } catch (error) { toast(errorMessage(error)); }
      } else if (event.data.type === 'railnote-aice:focus') {
        if (typeof event.data.active === 'boolean') setFocusMode(event.data.active);
      } else if (event.data.type === 'railnote-aice:notice') {
        if (typeof event.data.message === 'string') toast(event.data.message);
      } else if (event.data.type === 'railnote-aice:inset') {
        if (event.data.left === 0 || event.data.left === 60) document.documentElement.style.setProperty('--railnote-left-inset', `${event.data.left}px`);
      } else if (event.data.type === 'railnote-aice:flush') {
        try { captureEditor(); await flushSave(); notifyParent({ type: 'railnote-aice:flushed', requestId: event.data.requestId, ok: true }); }
        catch (error) { notifyParent({ type: 'railnote-aice:flushed', requestId: event.data.requestId, ok: false, error: errorMessage(error) }); }
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden' || !CLOUD_RECORDS || !ui.recordsReady) return;
      captureEditor();
      flushSave().then(() => records().flush()).catch(() => {});
    });
    window.addEventListener('beforeunload', event => {
      if (ui.revision === ui.savedRevision && !ui.unsavedCodes.size && !(CLOUD_RECORDS && parentRecords?.pending)) return;
      captureEditor(); backupDraft();
      if (CLOUD_RECORDS) flushSave().then(() => records().flush()).catch(() => {});
      else flushSave().catch(() => {});
      event.preventDefault(); event.returnValue = '';
    });
  }

  bindEvents();
  updateWorkspaceClock();
  setInterval(updateWorkspaceClock, 1000);
  bindPaneZoom();
  bindLayout();
  $('osNotice').hidden = /Windows/i.test(navigator.userAgent);
  $('startEnvironment').hidden = !$('osNotice').hidden;
  notifyParent({ type: 'railnote-aice:ready' });
  showView('connection');
  // First pairing starts with the user's click so a browser permission prompt has a clear trigger.
  // Previously paired browsers can still reconnect automatically.
  if (ui.token) connect({ automatic: true });
})();
