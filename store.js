// 저장소(localStorage)와 날짜 계산.

const KEYS = {
  items: 'todo-app.items.v2',
  legacyItems: 'todo-app.items.v1',
  settings: 'todo-app.settings.v1',
  summaries: 'todo-app.summaries.v1',
  apiKey: 'todo-app.apiKey',
};

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- 날짜 ----------

/** 기기 현지 시간 기준 'YYYY-MM-DD'. */
export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, n) {
  const date = parseDay(key);
  date.setDate(date.getDate() + n);
  return dayKey(date);
}

/** 그 날짜가 속한 주의 월요일. 한 주는 월요일에 시작해 일요일에 끝난다. */
export function weekStart(key) {
  const weekday = parseDay(key).getDay(); // 0 = 일요일
  return addDays(key, -((weekday + 6) % 7));
}

/** n달 뒤의 같은 날. 그 달에 그 날이 없으면 말일로 맞춘다 (1월 31일 + 1달 = 2월 28일). */
export function addMonths(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const first = new Date(y, m - 1 + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return dayKey(new Date(first.getFullYear(), first.getMonth(), Math.min(d, last)));
}

/** a가 b보다 며칠 뒤인지. */
export function diffDays(a, b) {
  return Math.round((parseDay(a) - parseDay(b)) / DAY_MS);
}

/** 그 날짜에 속하는 시각. 오늘이면 지금, 다른 날이면 그 날의 지금 시각. */
export function stampOn(day) {
  const now = new Date();
  if (day === dayKey(now)) return now.getTime();
  const date = parseDay(day);
  date.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
  return date.getTime();
}

/** 항목을 끝낸 날. */
export function doneDay(item) {
  return item.doneAt ? dayKey(new Date(item.doneAt)) : item.day;
}

// ---------- 읽기 · 쓰기 ----------

function read(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 공간을 쓸 수 없어도 화면은 계속 동작하게 둔다.
  }
}

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 'HH:MM' 꼴의 시각이면 그대로, 아니면 null. */
export const validTime = (value) => (typeof value === 'string' && TIME_RE.test(value) ? value : null);

/** 할 일이 아니라 적어 두기만 하는 기록(메모 · 아이디어)인지. */
export const isNote = (item) => item.kind === 'idea' || item.kind === 'memo';

/** 기록이 놓인 마지막 날. 여러 날에 걸친 일정이면 끝나는 날, 아니면 그 날. */
export const lastDay = (item) => (item.endDay > item.day ? item.endDay : item.day);

/** 그 날이 기록의 날(기간 일정이면 기간 안)인지. */
export const covers = (item, day) => item.day <= day && day <= lastDay(item);

export function normalizeItem(raw) {
  if (!raw || typeof raw.text !== 'string' || !raw.text.trim()) return null;
  const createdAt = Number(raw.createdAt) || Date.now();
  // v1 항목은 마감일(due)이 있으면 그 날, 없으면 만든 날에 둔다.
  const day = DAY_RE.test(raw.day)
    ? raw.day
    : DAY_RE.test(raw.due)
      ? raw.due
      : dayKey(new Date(createdAt));
  // 메모와 아이디어는 끝낼 일이 아니므로 완료도 시각도 없다.
  const kind = isNote(raw) ? raw.kind : null;
  const done = !kind && Boolean(raw.done);
  const item = {
    id: String(raw.id || newId()),
    text: raw.text.trim(),
    day,
    done,
    doneAt: done ? Number(raw.doneAt) || null : null,
    createdAt,
    source: raw.source === 'voice' ? 'voice' : 'text',
  };
  // 시각(예: '15:00')은 정해진 기록에만 둔다. 없는 기록은 예전 모양 그대로다.
  const time = kind ? null : validTime(raw.time);
  if (time) item.time = time;
  // 끝나는 날은 여러 날에 걸친 할 일에만 둔다 (시작한 날보다 뒤여야 한다).
  if (!kind && DAY_RE.test(raw.endDay) && raw.endDay > day) item.endDay = raw.endDay;
  // 종류도 메모일 때만 둔다. 없으면 할 일이다.
  if (kind) item.kind = kind;
  return item;
}

export function loadItems() {
  let raw = read(KEYS.items, null);
  if (!Array.isArray(raw)) raw = read(KEYS.legacyItems, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeItem).filter(Boolean);
}

export function saveItems(items) {
  write(KEYS.items, items);
}

export function loadSettings() {
  const raw = read(KEYS.settings, {});
  return {
    // null이면 "설치된 앱으로 열렸을 때만 켬"이라는 기본값을 쓴다.
    autoListen: typeof raw.autoListen === 'boolean' ? raw.autoListen : null,
  };
}

export function saveSettings(settings) {
  write(KEYS.settings, settings);
}

export function loadSummaries() {
  const raw = read(KEYS.summaries, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

export function saveSummaries(summaries) {
  write(KEYS.summaries, summaries);
}

export function getApiKey() {
  try {
    return localStorage.getItem(KEYS.apiKey) || '';
  } catch {
    return '';
  }
}

export function setApiKey(value) {
  try {
    if (value) localStorage.setItem(KEYS.apiKey, value);
    else localStorage.removeItem(KEYS.apiKey);
  } catch {
    // 무시
  }
}
