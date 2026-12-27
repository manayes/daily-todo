import * as store from './store.js';
import { interpret } from './parse.js';
import * as voice from './voice.js';
import { buildDayPrompt, summarizeDay } from './ai.js';
import * as sync from './sync.js';

const $ = (id) => document.getElementById(id);

const els = {
  prevDay: $('prev-day'),
  nextDay: $('next-day'),
  dateBtn: $('date-btn'),
  dateLabel: $('date-label'),
  dateRel: $('date-rel'),
  dateInput: $('date-input'),
  todayBtn: $('today-btn'),
  settingsBtn: $('settings-btn'),
  statRecorded: $('stat-recorded'),
  statDone: $('stat-done'),
  statRemaining: $('stat-remaining'),
  progressBar: $('progress-bar'),
  summaryNote: $('summary-note'),
  aiResult: $('ai-result'),
  aiBtn: $('ai-btn'),
  aiMeta: $('ai-meta'),
  aiClear: $('ai-clear'),
  aiStale: $('ai-stale'),
  lists: $('lists'),
  remainingSection: $('remaining-section'),
  remainingCount: $('remaining-count'),
  remainingList: $('remaining-list'),
  doneSection: $('done-section'),
  doneCount: $('done-count'),
  doneList: $('done-list'),
  empty: $('empty'),
  form: $('add-form'),
  text: $('add-text'),
  micBtn: $('mic-btn'),
  listen: $('listen'),
  listenText: $('listen-text'),
  listenCancel: $('listen-cancel'),
  listenFinish: $('listen-finish'),
  toast: $('toast'),
  settings: $('settings'),
  settingsClose: $('settings-close'),
  autoListen: $('auto-listen'),
  voiceNote: $('voice-note'),
  installBtn: $('install-btn'),
  keyForm: $('key-form'),
  apiKey: $('api-key'),
  keyState: $('key-state'),
  keyClear: $('key-clear'),
  syncState: $('sync-state'),
  syncSignin: $('sync-signin'),
  syncSignout: $('sync-signout'),
};

const ICONS = {
  next: 'M5 12h14 M13 6l6 6-6 6',
  edit: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
  delete: 'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 11v6 M14 11v6',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z M5 11a7 7 0 0 0 14 0 M12 18v3',
};

const dateFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
const shortDateFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' });

const formatDay = (day) => dateFormat.format(store.parseDay(day));
const formatShortDay = (day) => shortDateFormat.format(store.parseDay(day));
const formatTime = (ms) => timeFormat.format(new Date(ms));
/** 정리한 시각. 그 날이 아닌 다른 날에 정리했으면 날짜도 붙인다. */
const formatSummaryTime = (ms, day) =>
  store.dayKey(new Date(ms)) === day ? formatTime(ms) : `${formatShortDay(store.dayKey(new Date(ms)))} ${formatTime(ms)}`;

/** 홈 화면에 설치한 앱으로 열렸는지. */
const standalone =
  window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let items = store.loadItems();
let settings = store.loadSettings();
let summaries = store.loadSummaries();
let lastToday = store.dayKey();
let viewDay = lastToday;
let editingId = null;
let aiBusyDay = null;
let session = null; // 진행 중인 음성 듣기
let toastTimer = 0;
let hiddenAt = 0;
let installEvent = null;
let syncStatus = { configured: sync.configured, ready: false, user: null, remembered: false };
let syncBusy = false;

const autoListenOn = () => voice.supported && (settings.autoListen ?? standalone);

// ---------- 하루 단위로 묶기 ----------

function dayData(day) {
  const today = store.dayKey();

  // 오늘 화면에는 지난 날에 못 끝낸 일도 함께 보여 준다.
  const remaining = items
    .filter((t) => !t.done && (t.day === day || (day === today && t.day < today)))
    .sort((a, b) => (a.day === b.day ? b.createdAt - a.createdAt : a.day > b.day ? -1 : 1));

  const done = items
    .filter((t) => t.done && store.doneDay(t) === day)
    .sort((a, b) => (b.doneAt || b.createdAt) - (a.doneAt || a.createdAt));

  const recorded = items.filter((t) => store.dayKey(new Date(t.createdAt)) === day);

  return { remaining, done, recorded };
}

/**
 * 그 날 기록의 지문. AI 정리를 만든 뒤 기록이 바뀌었는지 알아보는 데 쓴다.
 * 그 날 끝낸 일과, 그 날 몫으로 남아 있던 일만 본다. 다음 날 이후에 끝낸 일은
 * 여전히 "그 날에는 남아 있던 일"로 쳐서, 지난 날의 정리가 괜히 낡아 보이지 않게 한다.
 */
function daySignature(day) {
  const lines = [];
  for (const t of items) {
    const doneOn = t.done ? store.doneDay(t) : null;
    if (doneOn === day) lines.push(`d|${t.id}|${t.text}`);
    else if (t.day === day && (!t.done || doneOn > day)) lines.push(`r|${t.id}|${t.text}`);
  }
  let hash = 5381;
  for (const ch of lines.sort().join('\n')) hash = (hash * 33 + ch.codePointAt(0)) >>> 0;
  return `${lines.length}-${hash.toString(36)}`;
}

function relativeLabel(day) {
  const diff = store.diffDays(day, store.dayKey());
  return { '-1': '어제', 0: '오늘', 1: '내일' }[diff] || '';
}

function summaryNote(data, day) {
  const total = data.remaining.length + data.done.length;
  if (total === 0 && data.recorded.length === 0) return '';

  const parts = [];
  if (total > 0 && data.remaining.length === 0) parts.push('모두 끝냈어요');

  const late = data.remaining.filter((t) => t.day < day).length;
  if (late) parts.push(`밀린 일 ${late}건 포함`);

  const voiceCount = data.recorded.filter((t) => t.source === 'voice').length;
  if (voiceCount) parts.push(`음성 기록 ${voiceCount}건`);

  if (data.recorded.length >= 2) {
    const times = data.recorded.map((t) => t.createdAt);
    const first = formatTime(Math.min(...times));
    const last = formatTime(Math.max(...times));
    parts.push(first === last ? `${first} 기록` : `${first} ~ ${last} 기록`);
  }
  return parts.join(' · ');
}

// ---------- 동작 ----------

const find = (id) => items.find((t) => t.id === id);

const itemsById = () => Object.fromEntries(items.map((t) => [t.id, t]));

function commit() {
  store.saveItems(items);
  sync.push('items', itemsById());
  render();
}

function addEntry(raw, source) {
  const parsed = interpret(raw, viewDay);
  if (!parsed.text) return;

  items.unshift({
    id: store.newId(),
    text: parsed.text,
    day: parsed.day,
    done: parsed.done,
    doneAt: parsed.done ? store.stampOn(parsed.day) : null,
    createdAt: Date.now(),
    source,
  });
  commit();

  // 눈앞에 그대로 보이는 평범한 입력에는 알림을 띄우지 않는다.
  const elsewhere = parsed.day !== viewDay;
  if (source === 'voice' || elsewhere || parsed.done) {
    const where = elsewhere ? `${relativeLabel(parsed.day) || formatShortDay(parsed.day)} ` : '';
    showToast(`${where}${parsed.done ? '한 일' : '할 일'}로 기록했어요`);
  }
}

function toggleItem(id) {
  const item = find(id);
  if (!item) return;
  const today = store.dayKey();

  if (item.done) {
    item.done = false;
    item.doneAt = null;
    // 되돌린 항목이 지금 화면에서 사라지지 않게 한다.
    const visible = item.day === viewDay || (viewDay === today && item.day < today);
    if (!visible) item.day = viewDay;
  } else {
    item.done = true;
    // 지난 날을 보며 체크하면 그 날 한 일로 남긴다.
    item.doneAt = store.stampOn(viewDay > today ? today : viewDay);
  }
  commit();
}

function renameItem(id, text) {
  const item = find(id);
  if (item && text) item.text = text;
  editingId = null;
  commit();
}

function deleteItem(id) {
  const index = items.findIndex((t) => t.id === id);
  if (index < 0) return;
  const [removed] = items.splice(index, 1);
  commit();
  showToast('삭제했어요', {
    label: '되돌리기',
    run() {
      items.splice(Math.min(index, items.length), 0, removed);
      commit();
    },
  });
}

function moveToNextDay(id) {
  const item = find(id);
  if (!item) return;
  item.day = store.addDays(viewDay, 1);
  commit();
  showToast(`${relativeLabel(item.day) || formatShortDay(item.day)}로 옮겼어요`);
}

function goToDay(day) {
  viewDay = day;
  editingId = null;
  render();
}

// ---------- 표시 ----------

function svgIcon(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function iconButton(kind, label) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `icon-btn ${kind}`;
  btn.dataset.action = kind;
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.append(svgIcon(ICONS[kind]));
  return btn;
}

function span(className, text) {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
}

function renderItem(item, day) {
  const li = document.createElement('li');
  li.className = 'item' + (item.done ? ' done' : '');
  li.dataset.id = item.id;

  const check = document.createElement('input');
  check.type = 'checkbox';
  check.className = 'check';
  check.checked = item.done;
  check.setAttribute('aria-label', `"${item.text}" 완료 표시`);

  const body = document.createElement('div');
  body.className = 'body';

  if (editingId === item.id) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'edit-input';
    input.value = item.text;
    input.maxLength = 200;
    input.setAttribute('aria-label', '기록 수정');
    body.append(input);
  } else {
    body.append(span('text', item.text));

    const meta = document.createElement('div');
    meta.className = 'meta';

    if (item.done) {
      if (item.doneAt) meta.append(span('', `${formatTime(item.doneAt)} 완료`));
    } else {
      const createdDay = store.dayKey(new Date(item.createdAt));
      meta.append(span('', createdDay === day ? formatTime(item.createdAt) : `${formatShortDay(createdDay)} 기록`));
    }

    if (item.source === 'voice') {
      const v = span('voice', '음성');
      v.prepend(svgIcon(ICONS.mic));
      meta.append(v);
    }

    if (!item.done && item.day < day) {
      meta.append(span('late', `${store.diffDays(day, item.day)}일 밀림`));
    }

    if (meta.childElementCount) body.append(meta);
  }

  const actions = document.createElement('div');
  actions.className = 'actions';
  if (!item.done) actions.append(iconButton('next', '다음 날로 옮기기'));
  actions.append(iconButton('edit', '수정'), iconButton('delete', '삭제'));

  li.append(check, body, actions);
  return li;
}

function render() {
  const today = store.dayKey();
  const data = dayData(viewDay);
  const total = data.remaining.length + data.done.length;

  // 날짜
  els.dateLabel.textContent = formatDay(viewDay);
  const rel = relativeLabel(viewDay);
  els.dateRel.textContent = rel;
  els.dateRel.hidden = !rel;
  els.dateInput.value = viewDay;
  els.todayBtn.hidden = viewDay === today;

  // 하루 정리
  els.statRecorded.textContent = data.recorded.length;
  els.statDone.textContent = data.done.length;
  els.statRemaining.textContent = data.remaining.length;
  els.progressBar.style.width = total ? `${(data.done.length / total) * 100}%` : '0';
  const note = summaryNote(data, viewDay);
  els.summaryNote.textContent = note;
  els.summaryNote.hidden = !note;

  // AI 정리
  const summary = summaries[viewDay];
  const busy = aiBusyDay === viewDay;
  els.aiResult.textContent = summary ? summary.text : '';
  els.aiResult.hidden = !summary;
  els.aiBtn.disabled = Boolean(aiBusyDay);
  els.aiBtn.textContent = busy ? '정리하는 중…' : summary ? '다시 정리하기' : 'AI로 정리하기';
  els.aiMeta.textContent = summary && !busy ? `${formatSummaryTime(summary.at, viewDay)}에 정리함` : '';
  els.aiClear.hidden = !summary || busy;
  // 지문 없이 저장된 예전 정리는 바뀌었는지 알 수 없으므로 표시하지 않는다.
  els.aiStale.hidden = !summary || busy || !summary.sig || summary.sig === daySignature(viewDay);

  // 목록
  els.remainingList.replaceChildren(...data.remaining.map((t) => renderItem(t, viewDay)));
  els.doneList.replaceChildren(...data.done.map((t) => renderItem(t, viewDay)));
  els.remainingCount.textContent = data.remaining.length;
  els.doneCount.textContent = data.done.length;
  els.remainingSection.hidden = data.remaining.length === 0;
  els.doneSection.hidden = data.done.length === 0;
  els.empty.hidden = total > 0;

  const editInput = els.lists.querySelector('.edit-input');
  if (editInput) {
    editInput.focus();
    editInput.setSelectionRange(editInput.value.length, editInput.value.length);
  }
}

function hideToast() {
  clearTimeout(toastTimer);
  els.toast.hidden = true;
}

function showToast(message, action) {
  clearTimeout(toastTimer);
  els.toast.replaceChildren(document.createTextNode(message));
  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      hideToast();
      action.run();
    });
    els.toast.append(btn);
  }
  els.toast.hidden = false;
  toastTimer = setTimeout(hideToast, action ? 6000 : 3000);
}

// ---------- 음성 기록 ----------

function startListening({ auto = false } = {}) {
  if (session) return;
  if (!voice.supported) {
    showToast('이 브라우저는 음성 인식을 지원하지 않아요. 크롬에서 열어 주세요.');
    return;
  }
  // 버튼으로 앱을 열어 바로 말할 때는 오늘에 기록한다.
  if (auto && viewDay !== store.dayKey()) goToDay(store.dayKey());

  els.listenText.textContent = '';
  els.listen.hidden = false;

  session = voice.listen({
    onText(text) {
      els.listenText.textContent = text;
    },
    onEnd({ text, error }) {
      session = null;
      els.listen.hidden = true;
      if (text) {
        addEntry(text, 'voice');
        return;
      }
      const message = voice.errorMessage(error || 'no-speech');
      if (message) showToast(message);
    },
  });
}

// ---------- AI 정리 ----------

async function runAi() {
  if (aiBusyDay) return;

  const apiKey = store.getApiKey();
  if (!apiKey) {
    openSettings('AI 정리를 쓰려면 먼저 Claude API 키를 넣어 주세요.');
    els.apiKey.focus();
    return;
  }

  const day = viewDay;
  const data = dayData(day);
  if (data.remaining.length + data.done.length === 0) {
    showToast('정리할 기록이 없어요.');
    return;
  }

  const sig = daySignature(day);
  aiBusyDay = day;
  render();
  try {
    const prompt = buildDayPrompt({
      dayLabel: formatDay(day),
      day,
      done: data.done,
      remaining: data.remaining,
    });
    const text = await summarizeDay({ apiKey, prompt });
    // 요청을 보낼 때의 기록 기준으로 지문을 남긴다. 기다리는 동안 바뀐 것도 "바뀜"으로 보인다.
    summaries[day] = { text, at: Date.now(), sig };
    commitSummaries();
  } catch (err) {
    showToast(err?.message || 'AI 정리에 실패했어요.');
  } finally {
    aiBusyDay = null;
    render();
  }
}

function commitSummaries() {
  store.saveSummaries(summaries);
  sync.push('summaries', summaries);
  render();
}

function clearSummary() {
  const day = viewDay;
  const removed = summaries[day];
  if (!removed || aiBusyDay) return;
  delete summaries[day];
  commitSummaries();
  showToast('정리를 지웠어요', {
    label: '되돌리기',
    run() {
      // 그 사이에 새로 정리했다면 새 글을 덮어쓰지 않는다.
      if (summaries[day]) return;
      summaries[day] = removed;
      commitSummaries();
    },
  });
}

// ---------- 설정 ----------

function renderKeyState(message) {
  const key = store.getApiKey();
  els.keyState.textContent =
    message || (key ? `저장된 키가 있어요 (끝자리 ${key.slice(-4)}).` : '저장된 키가 없어요.');
  els.keyClear.hidden = !key;
}

function openSettings(keyMessage) {
  els.autoListen.checked = settings.autoListen ?? standalone;
  els.autoListen.disabled = !voice.supported;
  els.voiceNote.textContent = !voice.supported
    ? '이 브라우저는 음성 인식을 지원하지 않아요. 안드로이드 크롬에서 열어 주세요.'
    : settings.autoListen === null && !standalone
      ? '홈 화면에 설치한 앱으로 열면 따로 켜지 않아도 기본으로 켜져요.'
      : '';
  els.apiKey.value = '';
  renderKeyState(keyMessage);
  renderSyncState();
  if (!els.settings.open) els.settings.showModal();
}

// ---------- 동기화 ----------

function renderSyncState(message) {
  const s = syncStatus;
  let text;
  if (!s.configured) {
    text = '아직 동기화가 설정되지 않았어요. 기록은 이 기기에만 저장돼요.';
  } else if (s.user) {
    const who = s.user.email || s.user.name || 'Google 계정';
    text = s.error
      ? `${who}로 로그인됨 · 동기화에 문제가 있어요 (${s.error}).`
      : `${who}로 로그인됨 · 기록이 자동으로 저장돼요.`;
  } else if (s.offline && s.remembered) {
    text = '지금은 오프라인이에요. 연결되면 그동안의 기록을 올려요.';
  } else if (s.offline) {
    text = '지금은 오프라인이라 로그인할 수 없어요.';
  } else {
    text = '로그인하지 않았어요. 기록은 이 기기에만 저장돼요.';
  }
  els.syncState.textContent = message || text;
  els.syncSignin.hidden = !s.configured || Boolean(s.user);
  els.syncSignout.hidden = !s.user;
  els.syncSignin.disabled = syncBusy;
}

function applyRemote(kind, remote) {
  if (kind === 'items') {
    items = Object.values(remote)
      .map(store.normalizeItem)
      .filter(Boolean)
      .sort((a, b) => b.createdAt - a.createdAt);
    store.saveItems(items);
  } else {
    summaries = Object.fromEntries(
      Object.entries(remote).filter(([, v]) => v && typeof v.text === 'string')
    );
    store.saveSummaries(summaries);
  }
  // 고치는 중인 입력칸을 다시 그려 지우지 않는다. 다음 그리기 때 반영된다.
  if (!editingId) render();
}

// ---------- 이벤트 ----------

els.prevDay.addEventListener('click', () => goToDay(store.addDays(viewDay, -1)));
els.nextDay.addEventListener('click', () => goToDay(store.addDays(viewDay, 1)));
els.todayBtn.addEventListener('click', () => goToDay(store.dayKey()));

els.dateBtn.addEventListener('click', () => {
  try {
    els.dateInput.showPicker();
  } catch {
    els.dateInput.focus();
    els.dateInput.click();
  }
});

els.dateInput.addEventListener('change', () => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(els.dateInput.value)) goToDay(els.dateInput.value);
});

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = els.text.value.trim();
  if (!text) {
    els.text.focus();
    return;
  }
  addEntry(text, 'text');
  els.text.value = '';
  els.text.focus();
});

els.micBtn.addEventListener('click', () => startListening());
els.listenFinish.addEventListener('click', () => session?.finish());
els.listenCancel.addEventListener('click', () => session?.cancel());
els.listen.addEventListener('click', (e) => {
  if (e.target === els.listen) session?.cancel();
});

els.aiBtn.addEventListener('click', runAi);
els.aiClear.addEventListener('click', clearSummary);

const idOf = (target) => target.closest('.item')?.dataset.id;

els.lists.addEventListener('change', (e) => {
  if (e.target.classList.contains('check')) toggleItem(idOf(e.target));
});

els.lists.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id = idOf(btn);
  switch (btn.dataset.action) {
    case 'delete':
      deleteItem(id);
      break;
    case 'next':
      moveToNextDay(id);
      break;
    case 'edit':
      editingId = id;
      render();
      break;
  }
});

els.lists.addEventListener('dblclick', (e) => {
  if (!e.target.classList.contains('text')) return;
  editingId = idOf(e.target);
  render();
});

els.lists.addEventListener('keydown', (e) => {
  if (!e.target.classList.contains('edit-input')) return;
  // 한글 조합 중의 Enter는 글자 확정용이므로 무시한다.
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter') {
    renameItem(idOf(e.target), e.target.value.trim());
  } else if (e.key === 'Escape') {
    editingId = null;
    render();
  }
});

els.lists.addEventListener('focusout', (e) => {
  if (!e.target.classList.contains('edit-input')) return;
  if (editingId !== idOf(e.target)) return; // Enter/Esc로 이미 처리됨
  renameItem(editingId, e.target.value.trim());
});

// 설정
els.settingsBtn.addEventListener('click', () => openSettings());
els.settingsClose.addEventListener('click', () => els.settings.close());
els.settings.addEventListener('click', (e) => {
  if (e.target === els.settings) els.settings.close(); // 바깥(배경)을 누르면 닫기
});

els.autoListen.addEventListener('change', () => {
  settings.autoListen = els.autoListen.checked;
  store.saveSettings(settings);
  els.voiceNote.textContent = '';
});

els.keyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const key = els.apiKey.value.trim();
  if (!key) return;
  store.setApiKey(key);
  els.apiKey.value = '';
  renderKeyState();
});

els.keyClear.addEventListener('click', () => {
  store.setApiKey('');
  renderKeyState();
});

els.syncSignin.addEventListener('click', async () => {
  syncBusy = true;
  renderSyncState('로그인 창을 여는 중…');
  try {
    await sync.signIn();
    syncBusy = false;
    renderSyncState();
  } catch (err) {
    syncBusy = false;
    renderSyncState(err?.message || '로그인하지 못했어요.');
  }
});

els.syncSignout.addEventListener('click', () => sync.signOutUser());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  els.installBtn.hidden = false;
});

els.installBtn.addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice;
  installEvent = null;
  els.installBtn.hidden = true;
});

// 앱이 다시 화면에 나올 때: 날짜가 바뀌었으면 따라가고, 설정에 따라 바로 듣는다.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    session?.finish();
    return;
  }

  const today = store.dayKey();
  if (today !== lastToday) {
    if (viewDay === lastToday) viewDay = today;
    lastToday = today;
  }
  render();

  if (autoListenOn() && !els.settings.open && Date.now() - hiddenAt > 1500) {
    startListening({ auto: true });
  }
});

// ---------- 시작 ----------

render();

sync.start({
  getLocal: (kind) => (kind === 'items' ? itemsById() : summaries),
  onRemote: applyRemote,
  onStatus(next) {
    syncStatus = next;
    if (!syncBusy) renderSyncState();
  },
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

if (new URLSearchParams(location.search).has('voice') || autoListenOn()) {
  startListening({ auto: true });
}
