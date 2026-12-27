// 말하거나 적은 문장에서 날짜, 시각, "이미 한 일인지"를 읽어낸다.
// 규칙 기반이라 틀릴 수 있고, 틀리면 화면에서 바로 고칠 수 있다.
//
// 날짜와 시각은 문장 맨 앞에 있을 때 읽고, 읽은 부분은 글에서 떼어 낸다.
//   "다음 주 화요일 오후 3시에 치과"  →  그 날, 15:00, "치과"
// 문장 중간의 시각("치과 3시에 가기")은 시각만 읽고 글은 그대로 둔다.
// 문장 중간의 날짜는 읽지 않는다. 잘못 읽어 엉뚱한 날에 넣는 것보다
// 글에 그대로 남겨 두는 편이 낫기 때문이다.

import { addDays, addMonths, dayKey, parseDay, weekStart } from './store.js';

const DONE_WORDS = /(완료|끝냄|끝남|마침|다녀옴)$/;
const PAST_ENDING = /(.)(습니다|어요|네요|다|어|음|네|지)$/u;
const NOT_PAST = new Set(['있', '겠']); // 받침이 ㅆ이지만 과거형이 아닌 글자

/** 한글 음절의 받침이 ㅆ인지. */
function endsWithSsang(ch) {
  const code = ch.charCodeAt(0) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 === 20;
}

/** "운동했다", "보고서 보냈어요", "장보기 완료"처럼 이미 끝난 일을 말하는 문장인지. */
export function looksDone(text) {
  const s = text.replace(/[\s.!~?…]+$/u, '');
  if (DONE_WORDS.test(s)) return true;
  const m = s.match(PAST_ENDING);
  return Boolean(m) && endsWithSsang(m[1]) && !NOT_PAST.has(m[1]);
}

// ---------- 메모 · 아이디어 ----------

const NOTE_WORDS = { 아이디어: 'idea', 메모: 'memo' };
// "아이디어 …", "메모: …", "아이디어는 …". "메모지 사기"처럼 붙여 쓴 말은 해당하지 않는다.
const NOTE_PREFIX = /^(아이디어|메모)(?:는|은)?[\s:,-]+(?=\S)/;

/**
 * "아이디어"나 "메모"로 시작하는 문장이면 종류와 나머지 글을 돌려준다. 아니면 null.
 * @returns {{ kind: 'idea'|'memo', text: string } | null}
 */
export function splitNote(raw) {
  const text = raw.replace(/\s+/g, ' ').trim();
  const m = text.match(NOTE_PREFIX);
  return m ? { kind: NOTE_WORDS[m[1]], text: text.slice(m[0].length).trim() } : null;
}

// ---------- 날짜 · 시각 표현 ----------

const DAY_WORDS = { 그저께: -2, 그제: -2, 엊그제: -2, 어제: -1, 오늘: 0, 내일: 1, 모레: 2, 내일모레: 2, 글피: 3 };
const WEEKDAYS = '월화수목금토일'; // 월요일이 0
const WEEK_WORDS = { 지난: -1, 저번: -1, 이번: 0, 다음: 1, 다다음: 2 };
const SPAN_WORDS = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 일주일: 7, 열흘: 10, 보름: 15 };
const HOUR_WORDS = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };

const PERIOD = '(오전|오후|아침|낮|점심|저녁|밤|새벽)';
// 표현 뒤에 붙는 조사와, 그 뒤의 띄어쓰기(또는 문장 끝)
const TAIL = '(?:에는|에도|은|는|에|까지|부터|쯤|경|도|날)?(?:[\\s,]+|$)';
const rx = (body) => new RegExp(`^(?:${body})${TAIL}`);

/** 실제로 있는 날짜면 'YYYY-MM-DD', 아니면 null (2월 30일 같은 것). */
function validDay(y, m, d) {
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? dayKey(date) : null;
}

/**
 * 날짜 표현들. 각 항목은 맞은 부분(m)과 { today, past }를 받아 날짜를 돌려준다.
 * past는 "다녀왔다"처럼 이미 지난 일을 말하는 문장인지로, 요일이나 날짜만 말했을 때
 * 지난 쪽으로 볼지 다가오는 쪽으로 볼지를 정한다.
 */
const DATE_RULES = [
  // 3일 뒤, 2주 후, 1개월 전
  {
    re: rx('(\\d{1,3})\\s?(일|주일|주|개월|달)\\s?(뒤|후|전)'),
    day(m, { today }) {
      const n = Number(m[1]) * (m[3] === '전' ? -1 : 1);
      if (m[2] === '일') return addDays(today, n);
      if (m[2] === '주' || m[2] === '주일') return addDays(today, n * 7);
      return addMonths(today, n);
    },
  },
  // 사흘 뒤, 일주일 후, 한 달 뒤
  {
    re: rx('(하루|이틀|사흘|나흘|닷새|일주일|열흘|보름|한\\s?달)\\s?(뒤|후|전)'),
    day(m, { today }) {
      const sign = m[2] === '전' ? -1 : 1;
      const span = SPAN_WORDS[m[1]];
      return span ? addDays(today, span * sign) : addMonths(today, sign);
    },
  },
  // 다음 주 화요일, 이번 주 금요일, 지난주 월요일. 요일 없이 "다음 주"만 말하면 그 주 월요일.
  {
    re: rx(`(지난|저번|이번|다음|다다음)\\s?주(?:\\s?([${WEEKDAYS}])요일)?`),
    day(m, { today }) {
      const offset = WEEK_WORDS[m[1]];
      if (!m[2] && offset <= 0) return null; // "이번 주에 끝내기"는 날짜가 아니다
      return addDays(weekStart(today), offset * 7 + (m[2] ? WEEKDAYS.indexOf(m[2]) : 0));
    },
  },
  // 다음 달 5일
  {
    re: rx('(지난|저번|이번|다음)\\s?달\\s?(\\d{1,2})일'),
    day(m, { today }) {
      const [y, mo] = addMonths(`${today.slice(0, 8)}01`, WEEK_WORDS[m[1]]).split('-').map(Number);
      return validDay(y, mo, Number(m[2]));
    },
  },
  // 2027년 1월 5일, 12월 30일, 12/30
  {
    re: rx('(?:(\\d{4})년\\s?)?(\\d{1,2})월\\s?(\\d{1,2})일|(\\d{1,2})/(\\d{1,2})'),
    day(m, { today, past }) {
      const month = Number(m[2] || m[4]);
      const date = Number(m[3] || m[5]);
      if (m[1]) return validDay(Number(m[1]), month, date);

      const year = Number(today.slice(0, 4));
      const day = validDay(year, month, date);
      if (!day) return null;
      // 지난 일이라면서 앞날이면 작년으로 본다.
      if (past) return day > today ? validDay(year - 1, month, date) : day;
      // 반년 넘게 지난 날짜는 내년 일정으로 본다. 최근에 지난 날짜는 뒤늦게 적는 기록으로 보고 그대로 둔다.
      return day < addMonths(today, -6) ? validDay(year + 1, month, date) : day;
    },
  },
  // 15일 (이번 달, 지났으면 다음 달). "3일 동안", "3일 연속" 같은 기간은 날짜가 아니다.
  {
    re: rx('(\\d{1,2})일(?!\\s?(?:동안|간|연속|치|째|만에|뒤|후|전|이내|내로|차))'),
    day(m, { today, past }) {
      const [y, mo] = today.split('-').map(Number);
      const day = validDay(y, mo, Number(m[1]));
      if (!day) return null;
      const shift = past ? (day > today ? -1 : 0) : day < today ? 1 : 0;
      if (!shift) return day;
      const [y2, mo2] = addMonths(`${today.slice(0, 8)}01`, shift).split('-').map(Number);
      return validDay(y2, mo2, Number(m[1]));
    },
  },
  // 어제, 오늘, 내일, 모레 …
  {
    re: rx('(그저께|그제|엊그제|어제|오늘|내일모레|내일|모레|글피)'),
    day: (m, { today }) => addDays(today, DAY_WORDS[m[1]]),
  },
  // 화요일: 다가오는 화요일(오늘 포함). 지난 일을 말할 때는 가장 최근의 화요일.
  {
    weekday: true,
    re: rx(`([${WEEKDAYS}])요일`),
    day(m, { today, past }) {
      const target = WEEKDAYS.indexOf(m[1]);
      const current = (parseDay(today).getDay() + 6) % 7;
      return addDays(today, past ? -((current - target + 7) % 7) : (target - current + 7) % 7);
    },
  },
];

// 오후 3시, 3시 반, 저녁 7시 30분, 세 시
const HOUR_FORM = `(?:${PERIOD}\\s?)?(\\d{1,2}|열한|열두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s?시(?:\\s?(\\d{1,2})분|\\s?(반))?`;
// 오후 3:30, 15:00
const COLON_FORM = `(?:${PERIOD}\\s?)?(\\d{1,2}):(\\d{2})`;

const hourTime = (m) => clock(m[1], HOUR_WORDS[m[2]] ?? Number(m[2]), m[4] ? 30 : Number(m[3] || 0));
const colonTime = (m) => clock(m[1], Number(m[2]), Number(m[3]));

const TIME_RULES = [
  { re: rx(HOUR_FORM), time: hourTime },
  { re: rx(COLON_FORM), time: colonTime },
];

// 문장 중간의 시각. 앞은 띄어쓰기, 뒤는 조사나 띄어쓰기여야 한다 ("3시간"은 시각이 아니다).
const INNER_TAIL = '(?:에는|에도|에|까지|부터|쯤|경|은|는|도)?(?=[\\s,.!?]|$)';
const INNER_TIME_RULES = [
  { re: new RegExp(`(?:^|\\s)${HOUR_FORM}${INNER_TAIL}`), time: hourTime },
  { re: new RegExp(`(?:^|\\s)${COLON_FORM}${INNER_TAIL}`), time: colonTime },
];

/** 글 어디에든 처음 나오는 시각. 없으면 null. */
function findTime(text) {
  let best = null;
  for (const rule of INNER_TIME_RULES) {
    const m = text.match(rule.re);
    const value = m && rule.time(m);
    if (value && (!best || m.index < best.index)) best = { index: m.index, value };
  }
  return best ? best.value : null;
}

/** 'HH:MM'. 오전·오후를 말하지 않은 1~7시는 오후로 본다(3시 회의 → 15:00). */
function clock(period, hour, minute) {
  if (hour > 24 || minute > 59 || (hour === 24 && minute > 0)) return null;
  let h = hour % 24;
  if (period === '오전' || period === '아침' || period === '새벽') {
    if (h === 12) h = 0;
    if (h > 12) return null;
  } else if (period === '밤') {
    if (h === 12) h = 0;
    else if (h >= 5 && h < 12) h += 12; // 밤 9시 → 21시, 밤 1시 → 01시
  } else if (period) {
    if (h < 12) h += 12; // 오후, 낮, 점심, 저녁
  } else if (h >= 1 && h <= 7) {
    h += 12;
  }
  return `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * @param {string} raw 말하거나 적은 문장
 * @param {string} baseDay 날짜 표현이 없을 때 넣을 날 (지금 보고 있는 날)
 * @param {Date} [now] 기준 시각 (시험용)
 * @returns {{ text: string, day: string, done: boolean, time: string|null, kind: 'idea'|'memo'|null }}
 */
export function interpret(raw, baseDay, now = new Date()) {
  const original = raw.replace(/\s+/g, ' ').trim();
  const today = dayKey(now);

  // 메모와 아이디어는 적은 그대로 둔다. 안에 나오는 날짜나 시각은 내용의 일부다.
  const note = splitNote(original);
  if (note) return { text: note.text, day: baseDay, done: false, time: null, kind: note.kind };

  // 1) 문장 맨 앞에서 날짜·시각 표현을 차례로 떼어 낸다.
  let rest = original;
  let dateHit = null; // { rule, m }
  let time = null;

  for (;;) {
    let advanced = false;

    for (const rule of DATE_RULES) {
      const m = rest.match(rule.re);
      if (!m) continue;
      if (dateHit) {
        if (!rule.weekday) continue; // 날짜는 한 번만. "12월 30일 수요일"의 요일은 그냥 넘긴다.
      } else {
        // 날짜로 풀리지 않는 표현(이번 주, 2월 30일)은 글로 남긴다.
        if (rule.day(m, { today, past: false }) === null) continue;
        dateHit = { rule, m };
      }
      rest = rest.slice(m[0].length);
      advanced = true;
      break;
    }
    if (advanced) continue;

    if (!time) {
      for (const rule of TIME_RULES) {
        const m = rest.match(rule.re);
        const value = m && rule.time(m);
        if (!value) continue;
        time = value;
        rest = rest.slice(m[0].length);
        advanced = true;
        break;
      }
    }
    if (!advanced) break;
  }

  // 날짜·시각만 있고 내용이 없으면 읽지 않은 것으로 한다.
  const text = rest.trim();
  if (!text) {
    return { text: original, day: baseDay, done: baseDay <= today && looksDone(original), time: null, kind: null };
  }

  // 2) 지난 일인지에 따라 날짜를 정한다.
  const past = looksDone(text);
  const day = dateHit ? dateHit.rule.day(dateHit.m, { today, past }) || baseDay : baseDay;

  // 3) 맨 앞에 시각이 없었으면 글 안에서 찾는다. 이때 글은 고치지 않는다.
  if (!time) time = findTime(text);

  // 앞날의 일은 끝났을 수 없다.
  return { text, day, done: day <= today && past, time, kind: null };
}
