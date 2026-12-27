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

export function normalizeItem(raw) {
  if (!raw || typeof raw.text !== 'string' || !raw.text.trim()) return null;
  const createdAt = Number(raw.createdAt) || Date.now();
  // v1 항목은 마감일(due)이 있으면 그 날, 없으면 만든 날에 둔다.
  const day = DAY_RE.test(raw.day)
    ? raw.day
    : DAY_RE.test(raw.due)
      ? raw.due
      : dayKey(new Date(createdAt));
  const done = Boolean(raw.done);
  return {
    id: String(raw.id || newId()),
    text: raw.text.trim(),
    day,
    done,
    doneAt: done ? Number(raw.doneAt) || null : null,
    createdAt,
    source: raw.source === 'voice' ? 'voice' : 'text',
  };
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
