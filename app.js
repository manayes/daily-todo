import * as store from './store.js';
import { interpret, splitNote } from './parse.js';
import * as voice from './voice.js';
import { buildDayPrompt, buildWeekPrompt, summarizeDay, summarizeWeek } from './ai.js';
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
  viewDayBtn: $('view-day'),
  viewWeekBtn: $('view-week'),
  dayView: $('day-view'),
  weekView: $('week-view'),
  weekRecorded: $('week-recorded'),
  weekDone: $('week-done'),
  weekRemaining: $('week-remaining'),
  weekProgress: $('week-progress'),
  weekNote: $('week-note'),
  weekDays: $('week-days'),
  weekEmpty: $('week-empty'),
  weekAiResult: $('week-ai-result'),
  weekAiBtn: $('week-ai-btn'),
  weekAiMeta: $('week-ai-meta'),
  weekAiClear: $('week-ai-clear'),
  weekAiStale: $('week-ai-stale'),
  viewMonthBtn: $('view-month'),
  monthView: $('month-view'),
  calGrid: $('cal-grid'),
  monthNote: $('month-note'),
  monthDay: $('month-day'),
  monthDayOpen: $('month-day-open'),
  monthDayCount: $('month-day-count'),
  monthDayList: $('month-day-list'),
  monthDayEmpty: $('month-day-empty'),
  searchOpen: $('search-open'),
  search: $('search'),
  searchInput: $('search-input'),
  searchClose: $('search-close'),
  searchNote: $('search-note'),
  searchResults: $('search-results'),
  searchAll: $('search-all'),
  help: $('help'),
  helpOpen: $('help-open'),
  helpLink: $('help-link'),
  helpClose: $('help-close'),
  helpSettings: $('help-settings'),
  searchNotes: $('search-notes'),
  notesSection: $('notes-section'),
  notesCount: $('notes-count'),
  notesList: $('notes-list'),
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
  task: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18Z M8 12l3 3 5-6',
  idea: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3Z',
  memo: 'M6 3h9l4 4v14H6Z M9 10h6 M9 14h6 M9 18h3',
};

const isNote = store.isNote;
const KIND_LABEL = { idea: '아이디어', memo: '메모' };

/** '아이디어' · '메모' · '한 일' · '남은 일' */
const statusLabel = (item) => (isNote(item) ? KIND_LABEL[item.kind] : item.done ? '한 일' : '남은 일');

const dateFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
const shortDateFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' });

const formatDay = (day) => dateFormat.format(store.parseDay(day));
const formatShortDay = (day) => shortDateFormat.format(store.parseDay(day));
const formatTime = (ms) => timeFormat.format(new Date(ms));
/** 정리한 시각. 그 날이 아닌 다른 날에 정리했으면 날짜도 붙인다. */
const formatSummaryTime = (ms, day) =>
  store.dayKey(new Date(ms)) === day ? formatTime(ms) : `${formatShortDay(store.dayKey(new Date(ms)))} ${formatTime(ms)}`;

/** 기록에 정해 둔 시각 'HH:MM'을 '오후 3:00'처럼 적는다. */
const formatClock = (time) => {
  const [h, m] = time.split(':').map(Number);
  return timeFormat.format(new Date(2000, 0, 1, h, m));
};

const monthFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long' });
const yearMonthFormat = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long' });

/** '12월'. 올해가 아니면 '2027년 1월'. */
function formatMonth(day) {
  const sameYear = day.slice(0, 4) === store.dayKey().slice(0, 4);
  return (sameYear ? monthFormat : yearMonthFormat).format(store.parseDay(day));
}

const weekdayFormat = new Intl.DateTimeFormat('ko-KR', { weekday: 'long' });
const dayOnlyFormat = new Intl.DateTimeFormat('ko-KR', { day: 'numeric' });

/** '12월 21일 ~ 27일'. 달이 바뀌면 뒤쪽에도 달을 적는다. */
function formatRange(start, end) {
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const tail = sameMonth ? dayOnlyFormat.format(store.parseDay(end)) : formatShortDay(end);
  return `${formatShortDay(start)} ~ ${tail}`;
}

const formatWeekRange = (start) => formatRange(start, store.addDays(start, 6));

/** 여러 날에 걸친 일정의 기간 '12월 28일 ~ 30일'. 하루짜리면 ''. */
const periodText = (item) => (item.endDay ? formatRange(item.day, item.endDay) : '');

/** 기록이 놓인 곳을 말로: 기간, 또는 '내일', 또는 '1월 5일'. */
const placeText = (item) => periodText(item) || relativeLabel(item.day) || formatShortDay(item.day);

function relativeWeekLabel(start) {
  const diff = store.diffDays(start, store.weekStart(store.dayKey())) / 7;
  return { '-1': '지난주', 0: '이번 주', 1: '다음 주' }[diff] || '';
}

/** 홈 화면에 설치한 앱으로 열렸는지. */
const standalone =
  window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let items = store.loadItems();
let settings = store.loadSettings();
let summaries = store.loadSummaries();
let lastToday = store.dayKey();
let viewDay = lastToday;
let viewMode = 'day'; // 'day' | 'week' | 'month'
let searchKind = 'all'; // 'all' | 'note'
let editingId = null;
let aiBusyDay = null; // 정리 중인 날('YYYY-MM-DD') 또는 주('week-YYYY-MM-DD')
let session = null; // 진행 중인 음성 듣기
let toastTimer = 0;
let hiddenAt = 0;
let installEvent = null;
let syncStatus = { configured: sync.configured, ready: false, user: null, remembered: false };
let syncBusy = false;

const autoListenOn = () => voice.supported && (settings.autoListen ?? standalone);

// ---------- 하루 단위로 묶기 ----------

/** 시각이 정해진 기록을 이른 순으로 앞에 둔다. 둘 다 시각이 없으면 0. */
function byTime(a, b) {
  if (a.time && b.time) return a.time < b.time ? -1 : a.time > b.time ? 1 : 0;
  return a.time ? -1 : b.time ? 1 : 0;
}

const { lastDay, covers } = store;

/** 끝낸 일이 그 날 목록에 나오는지: 끝낸 날, 그리고 기간 일정이면 기간의 모든 날. */
const shownDone = (t, day) => store.doneDay(t) === day || (Boolean(t.endDay) && covers(t, day));

function dayData(day) {
  const today = store.dayKey();

  // 오늘 화면에는 지난 날에 못 끝낸 일도 함께 보여 준다. 기간 일정은 기간 안의 날마다 나온다.
  const remaining = items
    .filter((t) => !t.done && !isNote(t) && (covers(t, day) || (day === today && lastDay(t) < today)))
    .sort((a, b) => (a.day === b.day ? byTime(a, b) || b.createdAt - a.createdAt : a.day > b.day ? -1 : 1));

  const done = items
    .filter((t) => t.done && shownDone(t, day))
    .sort((a, b) => (b.doneAt || b.createdAt) - (a.doneAt || a.createdAt));

  // 메모와 아이디어는 적은 날에만 있고, 다음 날로 밀리지 않는다.
  const notes = items.filter((t) => isNote(t) && t.day === day).sort((a, b) => b.createdAt - a.createdAt);

  const recorded = items.filter((t) => store.dayKey(new Date(t.createdAt)) === day);

  return { remaining, done, notes, recorded };
}

/**
 * 그 날 기록의 지문. AI 정리를 만든 뒤 기록이 바뀌었는지 알아보는 데 쓴다.
 * 그 날 끝낸 일과, 그 날 몫으로 남아 있던 일만 본다. 다음 날 이후에 끝낸 일은
 * 여전히 "그 날에는 남아 있던 일"로 쳐서, 지난 날의 정리가 괜히 낡아 보이지 않게 한다.
 */
const itemBody = (t) => `${t.id}|${t.text}${t.time ? `|${t.time}` : ''}${t.endDay ? `|~${t.endDay}` : ''}`;

function daySignature(day) {
  const lines = [];
  for (const t of items) {
    const doneOn = t.done ? store.doneDay(t) : null;
    // 시각과 기간은 있을 때만 붙여서, 그것이 없던 때 만든 정리의 지문과 어긋나지 않게 한다.
    const body = itemBody(t);
    if (isNote(t)) {
      if (t.day === day) lines.push(`n|${body}`);
      continue;
    }
    if (doneOn === day) lines.push(`d|${body}`);
    else if (covers(t, day) && (!t.done || doneOn > day)) lines.push(`r|${body}`);
    else if (t.done && t.endDay && covers(t, day)) lines.push(`d|${body}`);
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
  if (total === 0 && data.recorded.length === 0 && data.notes.length === 0) return '';

  const parts = [];
  if (total > 0 && data.remaining.length === 0) parts.push('모두 끝냈어요');
  if (data.notes.length) parts.push(`메모 ${data.notes.length}건`);

  const late = data.remaining.filter((t) => lastDay(t) < day).length;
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
  // 주간 화면에서는 보고 있는 '하루'가 없으므로 오늘을 기준으로 삼는다.
  const parsed = interpret(raw, viewMode === 'week' ? store.dayKey() : viewDay);
  if (!parsed.text) return;

  const item = {
    id: store.newId(),
    text: parsed.text,
    day: parsed.day,
    done: parsed.done,
    doneAt: parsed.done ? store.stampOn(parsed.endDay || parsed.day) : null,
    createdAt: Date.now(),
    source,
  };
  if (parsed.time) item.time = parsed.time;
  if (parsed.endDay) item.endDay = parsed.endDay;
  if (parsed.kind) item.kind = parsed.kind;
  items.unshift(item);
  commit();

  // 눈앞에 그대로 보이는 평범한 입력에는 알림을 띄우지 않는다.
  const elsewhere = viewMode === 'week' || !covers(item, viewDay);
  if (source === 'voice' || elsewhere || parsed.done || parsed.kind || parsed.endDay) {
    const where = elsewhere || parsed.endDay ? `${placeText(item)} ` : '';
    const when = parsed.time ? `${formatClock(parsed.time)} ` : '';
    showToast(
      `${where}${when}${parsed.kind ? KIND_LABEL[parsed.kind] : parsed.done ? '한 일' : '할 일'}로 기록했어요`,
      // 다른 날에 들어간 기록은 바로 가 볼 수 있게 한다.
      elsewhere ? { label: '보기', run: () => openItem(parsed.day, item.id) } : undefined
    );
  }
}

function toggleItem(id) {
  const item = find(id);
  if (!item || isNote(item)) return;
  const today = store.dayKey();

  if (item.done) {
    item.done = false;
    item.doneAt = null;
    // 되돌린 항목이 지금 화면에서 사라지지 않게 한다.
    const visible = covers(item, viewDay) || (viewDay === today && lastDay(item) < today);
    // 기간 일정은 길이를 그대로 두고, 보고 있는 날에 끝나도록 옮긴다.
    if (!visible) setDay(item, store.addDays(viewDay, store.diffDays(item.day, lastDay(item))));
  } else {
    item.done = true;
    // 지난 날을 보며 체크하면 그 날 한 일로 남긴다.
    item.doneAt = store.stampOn(viewDay > today ? today : viewDay);
  }
  commit();
}

/** 기록을 다른 날로 옮긴다. 기간 일정은 길이를 그대로 두고 통째로 옮긴다. */
function setDay(item, day) {
  if (item.endDay) item.endDay = store.addDays(item.endDay, store.diffDays(day, item.day));
  item.day = day;
}

/** 수정 칸에 보여 줄 날짜. 끝낸 하루짜리 일은 끝낸 날에 놓여 있으므로 그 날이다. */
const editDay = (item) => (item.done && !item.endDay ? store.doneDay(item) : item.day);

/** 같은 시각을 다른 날로 옮긴 값. */
function stampAt(ms, day) {
  const from = new Date(ms);
  const date = store.parseDay(day);
  date.setHours(from.getHours(), from.getMinutes(), from.getSeconds());
  return date.getTime();
}

/**
 * 고친 글, 시각, 날짜를 저장한다. 글을 비우면 원래 글을 두고, 시각을 비우면 시각을 없앤다.
 * day는 기록을 둘 날, endDay는 여러 날 일정이 끝나는 날(비우면 하루 일정)이다.
 */
function saveEdit(id, { text, time, day, endDay }) {
  const item = find(id);
  editingId = null;
  if (!item) {
    render();
    return;
  }
  const before = { day: item.day, endDay: item.endDay || null };

  // 할 일을 고치면서 맨 앞에 '메모'나 '아이디어'를 붙이면 메모로 바꾼다.
  const note = !isNote(item) && text ? splitNote(text) : null;
  if (note) {
    item.kind = note.kind;
    item.text = note.text;
    item.done = false;
    item.doneAt = null;
    delete item.time;
    delete item.endDay;
  } else {
    if (text) item.text = text;
    if (time && !isNote(item)) item.time = time;
    else delete item.time;
  }

  // 날짜를 바꿨으면 그 날로 옮긴다. 기간 일정은 끝나는 날도 같이 따라간다.
  if (day && day !== editDay(item)) {
    const single = !item.endDay;
    setDay(item, day);
    if (item.done && single) item.doneAt = stampAt(item.doneAt || item.createdAt, day);
  }
  // 끝나는 날 칸을 손댔으면 그 값으로 한다. 시작한 날보다 뒤가 아니면 하루 일정이다.
  if (!isNote(item) && endDay !== before.endDay) {
    if (endDay && endDay > item.day) item.endDay = endDay;
    else delete item.endDay;
  }
  commit();

  const moved = item.day !== before.day;
  const respanned = !isNote(item) && (item.endDay || null) !== before.endDay;
  const badEnd = !isNote(item) && endDay && endDay !== before.endDay && endDay < item.day;
  if (moved || respanned || badEnd) {
    const message = badEnd
      ? '끝나는 날이 시작보다 앞이라 하루 일정으로 뒀어요'
      : moved
        ? `${placeText(item)}로 옮겼어요`
        : item.endDay
          ? `기간을 ${placeText(item)}로 바꿨어요`
          : '하루 일정으로 바꿨어요';
    // 지금 보는 날에서 사라졌으면 바로 가 볼 수 있게 한다.
    showToast(message, covers(item, viewDay) ? undefined : { label: '보기', run: () => openItem(editDay(item), id) });
  }
}

/** 메모나 아이디어를 할 일로 바꾼다. 그 날의 남은 일이 된다. */
function turnIntoTask(id) {
  const item = find(id);
  if (!item || !isNote(item)) return;
  const kind = item.kind;
  delete item.kind;
  commit();
  showToast('할 일로 바꿨어요', {
    label: '되돌리기',
    run() {
      const again = find(id);
      if (!again || again.done) return;
      again.kind = kind;
      delete again.time;
      delete again.endDay;
      commit();
    },
  });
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
  // 밀린 일은 보고 있는 날의 다음 날부터 하도록 옮기고, 그 밖에는 하루 미룬다 (기간 일정은 통째로).
  setDay(item, lastDay(item) < viewDay ? store.addDays(viewDay, 1) : store.addDays(item.day, 1));
  commit();
  showToast(`${placeText(item)}로 옮겼어요`);
}

function goToDay(day) {
  viewDay = day;
  editingId = null;
  render();
}

function setViewMode(mode) {
  viewMode = mode;
  editingId = null;
  render();
  window.scrollTo(0, 0);
}

/** 주간 화면이나 검색 결과에서 고른 기록이 있는 날을 열고, 그 기록을 잠깐 강조한다. */
function openItem(day, id) {
  viewMode = 'day';
  goToDay(day);
  const row = id && [...els.lists.querySelectorAll('.item')].find((li) => li.dataset.id === id);
  if (!row) {
    window.scrollTo(0, 0);
    return;
  }
  row.classList.add('flash');
  row.scrollIntoView({ block: 'center' });
}

/** 기록이 놓인 날. 끝낸 일은 끝낸 날, 남은 일은 하기로 한 날. */
const homeDay = (item) => (item.done ? store.doneDay(item) : item.day);

// ---------- 주간 모아 보기 ----------

/**
 * 그 날에 끝낸 일과 그 날 몫으로 남은 일. 주간 화면과 달력에서 쓴다 (밀린 일은 넣지 않는다).
 * 기간 일정은 기간 안의 날마다 들어간다.
 */
function dayLists(day) {
  return {
    day,
    done: items
      .filter((t) => t.done && shownDone(t, day))
      .sort((a, b) => (a.doneAt || a.createdAt) - (b.doneAt || b.createdAt)),
    remaining: items
      .filter((t) => !t.done && !isNote(t) && covers(t, day))
      .sort((a, b) => byTime(a, b) || a.createdAt - b.createdAt),
    notes: items.filter((t) => isNote(t) && t.day === day).sort((a, b) => a.createdAt - b.createdAt),
  };
}

/** 주간 화면과 달력의 날짜 옆에 적는 '한 일 1 · 남은 일 2 · 메모 1'. */
function countsText(lists) {
  const counts = [];
  if (lists.done.length) counts.push(`한 일 ${lists.done.length}`);
  if (lists.remaining.length) counts.push(`남은 일 ${lists.remaining.length}`);
  if (lists.notes.length) counts.push(`메모 ${lists.notes.length}`);
  return counts.join(' · ');
}

const listRows = (lists) =>
  [...lists.remaining, ...lists.notes, ...lists.done].map((t) => renderRow(t, { day: lists.day }));

function weekData(start) {
  const end = store.addDays(start, 6);
  const today = store.dayKey();

  const days = Array.from({ length: 7 }, (_, i) => dayLists(store.addDays(start, i)));

  const recorded = items.filter((t) => {
    const created = store.dayKey(new Date(t.createdAt));
    return created >= start && created <= end;
  });

  // 기간 일정은 여러 날에 나오므로 한 번만 센다.
  const unique = (key) => new Set(days.flatMap((d) => d[key].map((t) => t.id))).size;

  return {
    days,
    recorded,
    done: unique('done'),
    remaining: unique('remaining'),
    // 이번 주를 볼 때만: 지난주 이전부터 끝내지 못하고 넘어온 일
    carried: today >= start && today <= end ? items.filter((t) => !t.done && !isNote(t) && lastDay(t) < start) : [],
  };
}

/** 한 주 정리를 저장하는 이름. 하루 정리(날짜)와 같은 곳에 둔다. */
const weekKey = (start) => `week-${start}`;

/** 그 주 기록의 지문. 주간 AI 정리를 만든 뒤 기록이 바뀌었는지 알아보는 데 쓴다. */
function weekSignature(data) {
  const body = itemBody;
  const lines = [];
  for (const d of data.days) {
    for (const t of d.done) lines.push(`d|${d.day}|${body(t)}`);
    for (const t of d.remaining) lines.push(`r|${body(t)}`);
    for (const t of d.notes) lines.push(`n|${body(t)}`);
  }
  for (const t of data.carried) lines.push(`c|${body(t)}`);
  let hash = 5381;
  for (const ch of lines.sort().join('\n')) hash = (hash * 33 + ch.codePointAt(0)) >>> 0;
  return `${lines.length}-${hash.toString(36)}`;
}

function weekNote(data) {
  const parts = [];
  if (data.done + data.remaining > 0 && data.remaining === 0) parts.push('모두 끝냈어요');

  const busiest = data.days.reduce((best, d) => (d.done.length > best.done.length ? d : best), data.days[0]);
  if (busiest.done.length >= 2) {
    parts.push(`가장 많이 끝낸 날 ${weekdayFormat.format(store.parseDay(busiest.day))} ${busiest.done.length}건`);
  }

  const voiceCount = data.recorded.filter((t) => t.source === 'voice').length;
  if (voiceCount) parts.push(`음성 기록 ${voiceCount}건`);
  if (data.carried.length) parts.push(`이전부터 밀린 일 ${data.carried.length}건`);
  return parts.join(' · ');
}

/** 주간 화면과 검색 결과에 쓰는 읽기 전용 줄. 누르면 그 날로 간다. */
function renderRow(item, { terms = [], showDay = false, day = '' } = {}) {
  const note = isNote(item);
  const li = document.createElement('li');
  li.className = 'row' + (note ? ' kind-note' : item.done ? ' done' : '');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'row-btn';
  btn.dataset.day = day || homeDay(item); // 기간 일정은 그 줄이 놓인 날을 연다
  btn.dataset.id = item.id;

  const body = document.createElement('span');
  body.className = 'body';
  const text = span('text', '');
  text.append(...highlight(item.text, terms));
  if (item.time) body.append(span('when', formatClock(item.time)));
  body.append(text);
  if (item.endDay && !showDay) body.append(span('period', periodText(item)));

  if (showDay) {
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.append(span('', periodText(item) || formatDay(homeDay(item))), span('', statusLabel(item)));
    body.append(meta);
  }

  const mark = span(note ? 'note-mark' : 'mark', '');
  if (note) mark.append(svgIcon(ICONS[item.kind]));
  mark.setAttribute('aria-hidden', 'true');
  btn.append(mark, body);
  if (!showDay) {
    const when = item.time ? `${formatClock(item.time)} ` : '';
    const period = item.endDay ? `, ${periodText(item)}` : '';
    btn.setAttribute('aria-label', `${statusLabel(item)}: ${when}${item.text}${period}`);
  }
  li.append(btn);
  return li;
}

function renderWeekGroup(title, chipText, countText, rows, day) {
  const section = document.createElement('section');
  section.className = 'group';

  const head = document.createElement('h2');
  head.className = 'week-head';
  if (day) {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'week-day-btn';
    open.dataset.day = day;
    open.textContent = title;
    if (chipText) open.append(span('chip', chipText));
    head.append(open);
  } else {
    head.append(span('', title));
  }
  head.append(span('count', countText));

  const list = document.createElement('ul');
  list.className = 'list rows';
  list.append(...rows);
  section.append(head, list);
  return section;
}

function renderWeek() {
  const start = store.weekStart(viewDay);
  const data = weekData(start);
  const total = data.done + data.remaining;

  els.weekRecorded.textContent = data.recorded.length;
  els.weekDone.textContent = data.done;
  els.weekRemaining.textContent = data.remaining;
  els.weekProgress.style.width = total ? `${(data.done / total) * 100}%` : '0';
  const note = weekNote(data);
  els.weekNote.textContent = note;
  els.weekNote.hidden = !note;

  const groups = data.days
    .filter((d) => d.done.length + d.remaining.length + d.notes.length > 0)
    .map((d) => renderWeekGroup(formatDay(d.day), relativeLabel(d.day), countsText(d), listRows(d), d.day));

  if (data.carried.length) {
    groups.push(
      renderWeekGroup('이전부터 밀린 일', '', `${data.carried.length}`, data.carried.map((t) => renderRow(t, { showDay: true })))
    );
  }

  els.weekDays.replaceChildren(...groups);
  els.weekEmpty.hidden = groups.length > 0;

  // 한 주 AI 정리
  const key = weekKey(start);
  const summary = summaries[key];
  const busy = aiBusyDay === key;
  els.weekAiResult.textContent = summary ? summary.text : '';
  els.weekAiResult.hidden = !summary;
  els.weekAiBtn.disabled = Boolean(aiBusyDay);
  els.weekAiBtn.textContent = busy ? '정리하는 중…' : summary ? '다시 정리하기' : 'AI로 한 주 정리하기';
  els.weekAiMeta.textContent =
    summary && !busy ? `${formatSummaryTime(summary.at, store.dayKey())}에 정리함` : '';
  els.weekAiClear.hidden = !summary || busy;
  els.weekAiStale.hidden = !summary || busy || !summary.sig || summary.sig === weekSignature(data);
}

// ---------- 달력 ----------

const countLabel = (n) => (n > 9 ? '9+' : String(n));

function renderMonth() {
  const today = store.dayKey();
  const first = `${viewDay.slice(0, 7)}-01`;
  const last = store.addDays(store.addMonths(first, 1), -1);

  // 화면에 나오는 날짜 범위: 월요일에 시작하는 주 단위로 채운다.
  const gridStart = store.weekStart(first);
  const gridEnd = store.addDays(store.weekStart(last), 6);

  // 날짜별로 남은 일과 한 일의 수를 센다. 기간 일정은 기간 안의 날마다 세고, 띠로도 잇는다.
  const remaining = new Map();
  const done = new Map();
  const notes = new Map();
  const spans = new Map(); // 날짜 → { prev, next, open }: 기간 일정의 띠
  const bump = (map, day) => map.set(day, (map.get(day) || 0) + 1);
  let monthDone = 0;
  let monthRemaining = 0;
  let monthNotes = 0;
  for (const t of items) {
    // 이 기록이 놓이는 날들 (화면에 나오는 범위 안에서)
    const days = [];
    if (isNote(t) || (t.done && !t.endDay)) {
      days.push(isNote(t) ? t.day : store.doneDay(t));
    } else {
      const to = lastDay(t) < gridEnd ? lastDay(t) : gridEnd;
      for (let day = t.day > gridStart ? t.day : gridStart; day <= to; day = store.addDays(day, 1)) {
        days.push(day);
        if (!t.endDay) continue;
        const band = spans.get(day) || { prev: false, next: false, open: false };
        band.prev = band.prev || day > t.day;
        band.next = band.next || day < t.endDay;
        band.open = band.open || !t.done;
        spans.set(day, band);
      }
      if (t.done && !covers(t, store.doneDay(t))) days.push(store.doneDay(t));
    }

    const map = isNote(t) ? notes : t.done ? done : remaining;
    for (const day of days) bump(map, day);
    // 이 달의 합계에는 기록 하나를 한 번만 센다.
    if (days.some((day) => day >= first && day <= last)) {
      if (isNote(t)) monthNotes += 1;
      else if (t.done) monthDone += 1;
      else monthRemaining += 1;
    }
  }

  // 앞뒤 달의 날은 흐리게 보인다.
  const cells = [];
  for (let day = gridStart; day <= gridEnd; day = store.addDays(day, 1)) {
    const inMonth = day >= first && day <= last;
    const r = remaining.get(day) || 0;
    const d = done.get(day) || 0;
    const n = notes.get(day) || 0;
    const band = spans.get(day);

    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cal-day';
    if (!inMonth) cell.classList.add('out');
    if (day === today) cell.classList.add('today');
    if (cells.length % 7 === 6) cell.classList.add('sun');
    cell.dataset.day = day;
    cell.setAttribute('aria-pressed', String(day === viewDay));
    cell.setAttribute(
      'aria-label',
      [formatDay(day), day === today && '오늘', r && `남은 일 ${r}건`, d && `한 일 ${d}건`, n && `메모 ${n}건`, band && '여러 날 일정']
        .filter(Boolean)
        .join(', ')
    );

    const marks = span('cal-marks', '');
    if (r) marks.append(span('cal-rem', countLabel(r)));
    if (d) marks.append(span('cal-done', `✓${countLabel(d)}`));
    if (n) marks.append(span('cal-note', ''));
    cell.append(span('cal-num', String(Number(day.slice(8)))), marks);
    if (band) {
      // 앞뒤 날로 이어지는 쪽은 칸 끝까지 붙여 한 줄로 보이게 한다.
      const bar = span('cal-span', '');
      if (band.prev) bar.classList.add('prev');
      if (band.next) bar.classList.add('next');
      if (!band.open) bar.classList.add('closed');
      cell.append(bar);
    }
    cells.push(cell);
  }
  els.calGrid.replaceChildren(...cells);
  els.monthNote.textContent =
    monthDone + monthRemaining + monthNotes
      ? `이 달 한 일 ${monthDone} · 남은 일 ${monthRemaining}${monthNotes ? ` · 메모 ${monthNotes}` : ''}`
      : '이 달의 기록이 없어요';

  // 고른 날의 기록
  const lists = dayLists(viewDay);
  const rel = relativeLabel(viewDay);
  els.monthDayOpen.textContent = formatDay(viewDay);
  if (rel) els.monthDayOpen.append(span('chip', rel));
  els.monthDayOpen.dataset.day = viewDay;

  els.monthDayCount.textContent = countsText(lists);

  // 하루 화면과 같은 줄이라 여기서 바로 체크하고 고칠 수 있다.
  const rows = [...lists.remaining, ...lists.notes, ...lists.done].map((t) => renderItem(t, viewDay));
  els.monthDayList.replaceChildren(...rows);
  els.monthDayList.hidden = rows.length === 0;
  els.monthDayEmpty.hidden = rows.length > 0;
}

// ---------- 검색 ----------

const SEARCH_LIMIT = 100;

const searchTerms = (query) => query.toLowerCase().split(/\s+/).filter(Boolean);

/** 글에서 검색어와 겹치는 부분을 <mark>로 감싼 노드 목록을 만든다. */
function highlight(text, terms) {
  if (!terms.length) return [document.createTextNode(text)];

  const lower = text.toLowerCase();
  const ranges = [];
  for (const term of terms) {
    for (let at = lower.indexOf(term); at >= 0; at = lower.indexOf(term, at + term.length)) {
      ranges.push([at, at + term.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);

  const nodes = [];
  let pos = 0;
  for (const [from, to] of ranges) {
    if (to <= pos) continue; // 앞의 표시와 완전히 겹침
    const begin = Math.max(from, pos);
    if (begin > pos) nodes.push(document.createTextNode(text.slice(pos, begin)));
    const mark = document.createElement('mark');
    mark.textContent = text.slice(begin, to);
    nodes.push(mark);
    pos = to;
  }
  if (pos < text.length) nodes.push(document.createTextNode(text.slice(pos)));
  return nodes;
}

function renderSearch() {
  const terms = searchTerms(els.searchInput.value);
  const notesOnly = searchKind === 'note';
  els.searchAll.setAttribute('aria-pressed', String(!notesOnly));
  els.searchNotes.setAttribute('aria-pressed', String(notesOnly));

  // 전체에서 찾을 때는 검색어가 있어야 한다. 메모만 볼 때는 검색어 없이도 모두 보여 준다.
  if (!terms.length && !notesOnly) {
    els.searchResults.hidden = true;
    els.searchResults.replaceChildren();
    els.searchNote.textContent = items.length
      ? `기록 ${items.length}건에서 찾아요. 단어를 띄어 쓰면 모두 들어 있는 기록만 보여요.`
      : '아직 기록이 없어요.';
    return;
  }

  const pool = notesOnly ? items.filter(isNote) : items;
  const found = pool
    .filter((t) => {
      const text = t.text.toLowerCase();
      return terms.every((term) => text.includes(term));
    })
    .sort((a, b) => (homeDay(a) === homeDay(b) ? b.createdAt - a.createdAt : homeDay(a) < homeDay(b) ? 1 : -1));

  const what = notesOnly ? '메모 · 아이디어 ' : '';
  els.searchNote.textContent = !found.length
    ? notesOnly && !pool.length
      ? "아직 메모가 없어요. '메모'나 '아이디어'로 시작해서 말하거나 적으면 메모로 남아요."
      : notesOnly
        ? '찾는 메모가 없어요.'
        : '찾는 기록이 없어요.'
    : found.length > SEARCH_LIMIT
      ? `${what}${found.length}건 중 최근 ${SEARCH_LIMIT}건만 보여요. 단어를 더 넣어 좁혀 보세요.`
      : `${what}${found.length}건`;
  els.searchResults.replaceChildren(
    ...found.slice(0, SEARCH_LIMIT).map((t) => renderRow(t, { terms, showDay: true }))
  );
  els.searchResults.hidden = found.length === 0;
}

function openSearch() {
  els.searchInput.value = '';
  searchKind = 'all';
  renderSearch();
  if (!els.search.open) els.search.showModal();
  els.searchInput.focus();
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

/** 수정 칸의 이름표 달린 입력칸. */
function editField(label, type, className, value, hint) {
  const wrap = document.createElement('label');
  wrap.className = 'edit-field';
  const input = document.createElement('input');
  input.type = type;
  input.className = className;
  input.value = value;
  input.setAttribute('aria-label', hint);
  input.title = hint;
  wrap.append(span('', label), input);
  return wrap;
}

function renderItem(item, day) {
  const note = isNote(item);
  const li = document.createElement('li');
  li.className = 'item' + (note ? ' kind-note' : item.done ? ' done' : '');
  li.dataset.id = item.id;

  // 할 일은 체크 동그라미, 메모와 아이디어는 그림 표시
  let lead;
  if (note) {
    lead = span('note-mark', '');
    lead.setAttribute('aria-hidden', 'true');
    lead.append(svgIcon(ICONS[item.kind]));
  } else {
    lead = document.createElement('input');
    lead.type = 'checkbox';
    lead.className = 'check';
    lead.checked = item.done;
    lead.setAttribute('aria-label', `"${item.text}" 완료 표시`);
  }

  const body = document.createElement('div');
  body.className = 'body';

  if (editingId === item.id) {
    li.classList.add('editing'); // 고치는 동안에는 오른쪽 버튼을 숨겨 칸을 넓힌다
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'edit-input';
    input.value = item.text;
    input.maxLength = 200;
    input.setAttribute('aria-label', '기록 수정');

    const row = document.createElement('div');
    row.className = 'edit-row';
    row.append(input, editField('날짜', 'date', 'edit-date', editDay(item), '기록을 둘 날짜'));
    if (!note) {
      row.append(
        editField('끝나는 날', 'date', 'edit-end', item.endDay || '', '여러 날 일정이 끝나는 날 (비우면 하루 일정)'),
        editField('시각', 'time', 'edit-time', item.time || '', '시각 (비우면 시각 없음)')
      );
    }

    const buttons = document.createElement('span');
    buttons.className = 'edit-buttons';
    for (const [action, label] of [['cancel', '취소'], ['save', '저장']]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `text-btn edit-${action}`;
      btn.dataset.action = action;
      btn.textContent = label;
      buttons.append(btn);
    }
    row.append(buttons);
    body.append(row);
  } else {
    body.append(span('text', item.text));

    const meta = document.createElement('div');
    meta.className = 'meta';

    if (note) meta.append(span('kind', KIND_LABEL[item.kind]));
    if (item.endDay) {
      // 기간 안의 날을 보고 있으면 며칠째인지도 적는다.
      const nth = covers(item, day) ? ` · ${store.diffDays(day, item.day) + 1}일째` : '';
      meta.append(span('period', `${periodText(item)}${nth}`));
    }
    if (item.time) meta.append(span('when', formatClock(item.time)));

    if (item.done) {
      if (item.doneAt) meta.append(span('', `${formatTime(item.doneAt)} 완료`));
    } else {
      const createdDay = store.dayKey(new Date(item.createdAt));
      // 예정 시각이 옆에 있으면 적은 시각과 헷갈리지 않게 '기록'을 붙인다.
      const created = `${formatTime(item.createdAt)}${item.time ? ' 기록' : ''}`;
      meta.append(span('', createdDay === day ? created : `${formatShortDay(createdDay)} 기록`));
    }

    if (item.source === 'voice') {
      const v = span('voice', '음성');
      v.prepend(svgIcon(ICONS.mic));
      meta.append(v);
    }

    if (!item.done && lastDay(item) < day) {
      meta.append(span('late', `${store.diffDays(day, lastDay(item))}일 밀림`));
    }

    if (meta.childElementCount) body.append(meta);
  }

  const actions = document.createElement('div');
  actions.className = 'actions';
  if (note) actions.append(iconButton('task', '할 일로 바꾸기'));
  else if (!item.done) actions.append(iconButton('next', '다음 날로 옮기기'));
  actions.append(iconButton('edit', '수정'), iconButton('delete', '삭제'));

  li.append(lead, body, actions);
  return li;
}

function render() {
  const today = store.dayKey();
  const data = dayData(viewDay);
  const total = data.remaining.length + data.done.length;

  // 날짜
  const week = viewMode === 'week';
  const month = viewMode === 'month';
  const weekStartDay = store.weekStart(viewDay);
  const unit = week ? '주' : month ? '달' : '날';
  let label = formatDay(viewDay);
  let rel = relativeLabel(viewDay);
  let onCurrent = viewDay === today;
  if (week) {
    label = formatWeekRange(weekStartDay);
    rel = relativeWeekLabel(weekStartDay);
    onCurrent = weekStartDay === store.weekStart(today);
  } else if (month) {
    label = formatMonth(viewDay);
    rel = viewDay.slice(0, 7) === today.slice(0, 7) ? '이번 달' : '';
  }
  els.dateLabel.textContent = label;
  els.dateRel.textContent = rel;
  // 주간 화면은 날짜 줄이 길어서, 다른 주를 볼 때는 '이번 주로' 버튼에 자리를 내준다.
  els.dateRel.hidden = !rel || (week && !onCurrent);
  els.dateBtn.classList.toggle('range', week);
  els.dateInput.value = viewDay;
  els.todayBtn.hidden = onCurrent;
  els.todayBtn.textContent = week ? '이번 주로' : '오늘로';
  els.prevDay.setAttribute('aria-label', `이전 ${unit}`);
  els.nextDay.setAttribute('aria-label', `다음 ${unit}`);

  // 보기
  els.viewDayBtn.setAttribute('aria-pressed', String(viewMode === 'day'));
  els.viewWeekBtn.setAttribute('aria-pressed', String(week));
  els.viewMonthBtn.setAttribute('aria-pressed', String(month));
  els.dayView.hidden = viewMode !== 'day';
  els.weekView.hidden = !week;
  els.monthView.hidden = !month;
  if (week) renderWeek();
  if (month) renderMonth();
  if (els.search.open) renderSearch();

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
  els.notesList.replaceChildren(...data.notes.map((t) => renderItem(t, viewDay)));
  els.remainingCount.textContent = data.remaining.length;
  els.doneCount.textContent = data.done.length;
  els.notesCount.textContent = data.notes.length;
  els.remainingSection.hidden = data.remaining.length === 0;
  els.doneSection.hidden = data.done.length === 0;
  els.notesSection.hidden = data.notes.length === 0;
  els.empty.hidden = total + data.notes.length > 0;

  // 달력에서는 아래 목록의 칸이 보이는 칸이다.
  const editInput = (month ? els.monthDayList : els.lists).querySelector('.edit-input');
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

/** 저장된 API 키. 없으면 설정을 열어 넣게 하고 null을 돌려준다. */
function requireApiKey() {
  const apiKey = store.getApiKey();
  if (apiKey) return apiKey;
  openSettings('AI 정리를 쓰려면 먼저 Claude API 키를 넣어 주세요.');
  els.apiKey.focus();
  return null;
}

/**
 * 정리를 요청해서 key(날짜 또는 주) 아래에 저장한다.
 * sig는 요청을 보낼 때의 기록 지문이다. 기다리는 동안 바뀐 것도 "바뀜"으로 보인다.
 */
async function requestSummary({ key, sig, apiKey, prompt, summarize }) {
  aiBusyDay = key;
  render();
  try {
    const text = await summarize({ apiKey, prompt });
    summaries[key] = { text, at: Date.now(), sig };
    commitSummaries();
  } catch (err) {
    showToast(err?.message || 'AI 정리에 실패했어요.');
  } finally {
    aiBusyDay = null;
    render();
  }
}

function runAi() {
  if (aiBusyDay) return;
  const apiKey = requireApiKey();
  if (!apiKey) return;

  const day = viewDay;
  const data = dayData(day);
  if (data.remaining.length + data.done.length + data.notes.length === 0) {
    showToast('정리할 기록이 없어요.');
    return;
  }

  requestSummary({
    key: day,
    sig: daySignature(day),
    apiKey,
    prompt: buildDayPrompt({
      dayLabel: formatDay(day),
      day,
      done: data.done,
      remaining: data.remaining,
      notes: data.notes,
    }),
    summarize: summarizeDay,
  });
}

function runWeekAi() {
  if (aiBusyDay) return;
  const apiKey = requireApiKey();
  if (!apiKey) return;

  const start = store.weekStart(viewDay);
  const end = store.addDays(start, 6);
  const today = store.dayKey();
  const data = weekData(start);
  const days = data.days.filter((d) => d.done.length + d.remaining.length + d.notes.length > 0);
  if (days.length + data.carried.length === 0) {
    showToast('정리할 기록이 없어요.');
    return;
  }

  requestSummary({
    key: weekKey(start),
    sig: weekSignature(data),
    apiKey,
    prompt: buildWeekPrompt({
      rangeLabel: formatWeekRange(start),
      state: today > end ? 'past' : today < start ? 'future' : 'current',
      todayLabel: formatDay(today),
      days: days.map((d) => ({ ...d, label: formatDay(d.day) })),
      carried: data.carried,
    }),
    summarize: summarizeWeek,
  });
}

function commitSummaries() {
  store.saveSummaries(summaries);
  sync.push('summaries', summaries);
  render();
}

/** key(날짜 또는 주)의 정리를 지운다. */
function clearSummary(day) {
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

/** 화살표 한 번에 하루, 한 주, 또는 한 달씩 옮긴다. */
const shifted = (dir) =>
  viewMode === 'month' ? store.addMonths(viewDay, dir) : store.addDays(viewDay, dir * (viewMode === 'week' ? 7 : 1));
els.prevDay.addEventListener('click', () => goToDay(shifted(-1)));
els.nextDay.addEventListener('click', () => goToDay(shifted(1)));

els.viewDayBtn.addEventListener('click', () => setViewMode('day'));
els.viewWeekBtn.addEventListener('click', () => setViewMode('week'));
els.viewMonthBtn.addEventListener('click', () => setViewMode('month'));

// 달력: 날짜를 누르면 그 날을 고르고, 고른 날을 한 번 더 누르면 그 날 화면을 연다.
els.calGrid.addEventListener('click', (e) => {
  const cell = e.target.closest('.cal-day');
  if (!cell) return;
  if (cell.dataset.day === viewDay) {
    setViewMode('day');
    return;
  }
  goToDay(cell.dataset.day);
  els.calGrid.querySelector('[aria-pressed="true"]')?.focus();
});

els.monthDay.addEventListener('click', (e) => {
  const target = e.target.closest('[data-day]');
  if (target) openItem(target.dataset.day, target.dataset.id);
});

// 주간 화면: 날짜나 기록을 누르면 그 날을 연다.
els.weekDays.addEventListener('click', (e) => {
  const target = e.target.closest('[data-day]');
  if (target) openItem(target.dataset.day, target.dataset.id);
});

// 검색
els.searchOpen.addEventListener('click', openSearch);
els.searchClose.addEventListener('click', () => els.search.close());
els.searchInput.addEventListener('input', renderSearch);
els.searchAll.addEventListener('click', () => {
  searchKind = 'all';
  renderSearch();
});
els.searchNotes.addEventListener('click', () => {
  searchKind = 'note';
  renderSearch();
});
els.search.addEventListener('click', (e) => {
  if (e.target === els.search) {
    els.search.close(); // 바깥(배경)을 누르면 닫기
    return;
  }
  const target = e.target.closest('[data-day]');
  if (!target) return;
  els.search.close();
  openItem(target.dataset.day, target.dataset.id);
});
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
els.aiClear.addEventListener('click', () => clearSummary(viewDay));
els.weekAiBtn.addEventListener('click', runWeekAi);
els.weekAiClear.addEventListener('click', () => clearSummary(weekKey(store.weekStart(viewDay))));

const idOf = (target) => target.closest('.item')?.dataset.id;

// 고치는 칸: 글, 날짜, 끝나는 날, 시각
const EDIT_FIELDS = ['edit-input', 'edit-date', 'edit-end', 'edit-time'];
const isEditField = (el) => EDIT_FIELDS.some((name) => el?.classList?.contains(name));
const validDayValue = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : null);

function saveEditFrom(el) {
  const li = el.closest('.item');
  const value = (name) => li.querySelector(`.${name}`)?.value || ''; // 메모에는 시각과 끝나는 날 칸이 없다
  saveEdit(li.dataset.id, {
    text: value('edit-input').trim(),
    time: store.validTime(value('edit-time').slice(0, 5)),
    day: validDayValue(value('edit-date')),
    endDay: validDayValue(value('edit-end')),
  });
}

/** 다른 기록을 고치러 가기 전에, 열려 있는 수정 칸을 저장한다. */
function startEdit(root, id) {
  const open = root.querySelector('.item.editing');
  if (open && open.dataset.id !== id) saveEditFrom(open);
  editingId = id;
  render();
}

// 하루 화면의 목록과 달력 아래 목록은 같은 줄을 쓰고, 같은 동작을 한다.
for (const root of [els.lists, els.monthDayList]) {
  root.addEventListener('change', (e) => {
    if (e.target.classList.contains('check')) toggleItem(idOf(e.target));
  });

  root.addEventListener('click', (e) => {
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
      case 'task':
        turnIntoTask(id);
        break;
      case 'edit':
        startEdit(root, id);
        break;
      case 'save':
        saveEditFrom(btn);
        break;
      case 'cancel':
        editingId = null;
        render();
        break;
    }
  });

  root.addEventListener('dblclick', (e) => {
    if (e.target.classList.contains('text')) startEdit(root, idOf(e.target));
  });

  root.addEventListener('keydown', (e) => {
    if (!isEditField(e.target)) return;
    // 한글 조합 중의 Enter는 글자 확정용이므로 무시한다.
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      saveEditFrom(e.target);
    } else if (e.key === 'Escape') {
      editingId = null;
      render();
    }
  });

  // 수정 칸을 떠나 다른 곳으로 가면 저장한다. 칸 사이를 오가거나, 날짜·시각 고르는 창이 뜨거나,
  // 빈 곳을 눌러 초점만 사라진 때에는 그대로 둔다 (저장 · 취소 버튼이 있다).
  root.addEventListener('focusout', (e) => {
    if (!isEditField(e.target)) return;
    const li = e.target.closest('.item');
    if (editingId !== li.dataset.id) return; // Enter/Esc로 이미 처리됨
    if (!e.relatedTarget || li.contains(e.relatedTarget)) return;
    saveEditFrom(e.target);
  });
}

// 사용법
function openHelp() {
  if (!els.help.open) els.help.showModal();
  els.help.scrollTop = 0;
}
els.helpOpen.addEventListener('click', openHelp);
els.helpLink.addEventListener('click', openHelp);
els.helpClose.addEventListener('click', () => els.help.close());
els.help.addEventListener('click', (e) => {
  if (e.target === els.help) els.help.close(); // 바깥(배경)을 누르면 닫기
});
els.helpSettings.addEventListener('click', () => {
  els.help.close();
  openSettings();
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

  if (autoListenOn() && !els.settings.open && !els.help.open && Date.now() - hiddenAt > 1500) {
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
