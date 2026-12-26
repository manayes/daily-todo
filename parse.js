// 말하거나 적은 문장에서 날짜와 "이미 한 일인지"를 읽어낸다.
// 규칙 기반이라 틀릴 수 있고, 틀리면 화면에서 바로 고칠 수 있다.

import { addDays, dayKey } from './store.js';

const DAY_WORDS = { 그저께: -2, 그제: -2, 어제: -1, 오늘: 0, 내일: 1, 모레: 2 };
const LEADING_DAY = /^(그저께|그제|어제|오늘|내일|모레)(?:은|는|까지|에|도)?[\s,]+/;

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

/**
 * @param {string} raw 말하거나 적은 문장
 * @param {string} baseDay 날짜 표현이 없을 때 넣을 날 (지금 보고 있는 날)
 * @returns {{ text: string, day: string, done: boolean }}
 */
export function interpret(raw, baseDay) {
  let text = raw.replace(/\s+/g, ' ').trim();
  let day = baseDay;

  const lead = text.match(LEADING_DAY);
  if (lead && text.length > lead[0].length) {
    day = addDays(dayKey(), DAY_WORDS[lead[1]]);
    text = text.slice(lead[0].length).trim();
  }

  // 앞날의 일은 끝났을 수 없다.
  const done = day <= dayKey() && looksDone(text);
  return { text, day, done };
}
