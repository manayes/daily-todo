// 하루 또는 한 주의 기록을 Claude로 요약한다. 사용자가 버튼을 눌렀을 때만 호출된다.
//
// 이 앱은 서버가 없어서 브라우저에서 API를 직접 부른다. API 키는 사용자가
// 설정 화면에 직접 넣고, 이 기기의 localStorage에만 저장되며,
// api.anthropic.com으로만 전송된다.

const SDK_URL = 'https://esm.sh/@anthropic-ai/sdk@1.25.0';
const MODEL = 'claude-opus-5-6';

const VOICE_NOTE =
  '기록 상당수는 음성 인식으로 들어와서 오타나 끊긴 문장이 섞여 있을 수 있습니다. 뜻을 헤아려 자연스러운 문장으로 다듬되, 기록에 없는 일을 지어내지는 마세요.';
const PERIOD_NOTE =
  '"기간"이 붙은 일은 여러 날에 걸친 하나의 일정입니다. 여러 날에 되풀이되어 나와도 한 가지 일로 다뤄 주세요.';
const NOTES_NOTE =
  '메모와 아이디어는 할 일이 아닙니다. 끝낸 일이나 남은 일에 섞지 말고, 있으면 마지막에 따로 짧게 정리해 주세요.';

const SYSTEM = [
  '당신은 사용자가 하루 동안 말하거나 적어 둔 할 일 기록을 정리해 주는 도우미입니다.',
  VOICE_NOTE,
  '결과는 휴대폰 화면에 일반 텍스트 그대로 표시됩니다. 마크다운 기호(#, *, - 등) 없이 짧은 문단과 줄바꿈만 쓰고, 휴대폰 한 화면 안팎의 분량으로 써 주세요.',
  '하루를 한두 문장으로 요약한 다음, 끝낸 일, 남은 일과 다음에 먼저 하면 좋을 일을 차례로 적어 주세요. 해당하는 내용이 없는 부분은 건너뛰어도 됩니다.',
  PERIOD_NOTE,
  NOTES_NOTE,
].join('\n');

const WEEK_SYSTEM = [
  '당신은 사용자가 한 주 동안 말하거나 적어 둔 할 일 기록을 정리해 주는 도우미입니다.',
  VOICE_NOTE,
  '결과는 휴대폰 화면에 일반 텍스트 그대로 표시됩니다. 마크다운 기호(#, *, - 등) 없이 짧은 문단과 줄바꿈만 쓰고, 휴대폰 한두 화면 분량으로 써 주세요.',
  '한 주를 두세 문장으로 요약한 다음, 끝낸 일을 날짜순으로 늘어놓지 말고 비슷한 일끼리 묶어서 적어 주세요. 이어서 아직 남은 일과 여러 날 밀린 일, 다음에 먼저 하면 좋을 일을 차례로 적어 주세요. 해당하는 내용이 없는 부분은 건너뛰어도 됩니다.',
  '기록에서 드러나는 흐름(예: 특정 요일에 일이 몰림, 같은 일이 계속 밀림)이 있으면 한두 문장으로 짚어 주세요. 기록만으로 알 수 없는 것은 추측하지 마세요.',
  '주가 아직 진행 중이면 지금까지의 기록만으로 정리하고, 남은 날에 먼저 할 일을 알려 주세요.',
  PERIOD_NOTE,
  NOTES_NOTE,
].join('\n');

let sdkPromise;

function loadSdk() {
  if (!sdkPromise) {
    sdkPromise = import(SDK_URL).then((m) => m.default);
    sdkPromise.catch(() => {
      sdkPromise = undefined; // 다음에 다시 시도할 수 있게
    });
  }
  return sdkPromise;
}

const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' });
const time = (ms) => timeFormat.format(new Date(ms));

/** 기록 한 줄. 예정 시각과, 여러 날에 걸친 일정이면 기간을 붙인다. */
const itemLine = (t) =>
  `- ${t.text}${t.time ? ` (예정 시각 ${t.time})` : ''}${t.endDay ? ` (기간 ${t.day} ~ ${t.endDay})` : ''}`;

/** 하루 기록을 모델에게 보낼 글로 만든다. */
export function buildDayPrompt({ dayLabel, day, done, remaining, notes = [] }) {
  const lines = [`날짜: ${dayLabel}`, ''];

  lines.push(`끝낸 일 (${done.length}건)`);
  if (done.length === 0) lines.push('없음');
  for (const t of done) lines.push(`${itemLine(t)}${t.doneAt ? ` (${time(t.doneAt)} 완료)` : ''}`);

  lines.push('', `남은 일 (${remaining.length}건)`);
  if (remaining.length === 0) lines.push('없음');
  for (const t of remaining) {
    const due = t.endDay || t.day;
    lines.push(`${itemLine(t)}${due < day ? ` (${due}부터 밀림)` : ''}`);
  }

  if (notes.length) {
    lines.push('', `메모 · 아이디어 (${notes.length}건)`);
    for (const t of notes) lines.push(`- [${t.kind === 'idea' ? '아이디어' : '메모'}] ${t.text}`);
  }

  lines.push('', '위 기록으로 이 날을 정리해 주세요.');
  return lines.join('\n');
}

/**
 * 한 주 기록을 모델에게 보낼 글로 만든다.
 * @param {{
 *   rangeLabel: string,
 *   state: 'past'|'current'|'future',
 *   todayLabel: string,
 *   days: { label: string, done: object[], remaining: object[], notes: object[] }[],
 *   carried: object[],
 * }} week days에는 기록이 있는 날만 넣는다.
 */
export function buildWeekPrompt({ rangeLabel, state, todayLabel, days, carried }) {
  const lines = [`기간: ${rangeLabel} (월요일 ~ 일요일)`];
  lines.push(
    state === 'current'
      ? `상태: 아직 진행 중인 주입니다. 오늘은 ${todayLabel}입니다.`
      : state === 'future'
        ? `상태: 아직 시작하지 않은 주입니다. 오늘은 ${todayLabel}입니다.`
        : '상태: 이미 지난 주입니다.'
  );

  // 기간 일정은 여러 날에 나오므로 합계에는 한 번만 센다.
  const done = new Set();
  const remaining = new Set();
  let notes = 0;
  for (const d of days) {
    lines.push('', `[${d.label}]`);
    if (d.done.length) {
      lines.push('끝낸 일');
      for (const t of d.done) lines.push(itemLine(t));
    }
    if (d.remaining.length) {
      lines.push('남은 일');
      for (const t of d.remaining) lines.push(itemLine(t));
    }
    if (d.notes.length) {
      lines.push('메모 · 아이디어');
      for (const t of d.notes) lines.push(`- [${t.kind === 'idea' ? '아이디어' : '메모'}] ${t.text}`);
    }
    for (const t of d.done) done.add(t.id);
    for (const t of d.remaining) remaining.add(t.id);
    notes += d.notes.length;
  }

  if (carried.length) {
    lines.push('', `이전 주부터 밀린 일 (${carried.length}건)`);
    for (const t of carried) lines.push(`${itemLine(t)} (${t.endDay || t.day}부터 밀림)`);
  }

  lines.push('', `합계: 끝낸 일 ${done.size}건, 남은 일 ${remaining.size}건, 메모 · 아이디어 ${notes}건`);
  lines.push('', '위 기록으로 이 한 주를 정리해 주세요.');
  return lines.join('\n');
}

/**
 * @param {{ apiKey: string, prompt: string }} args
 * @returns {Promise<string>} 정리된 글
 */
export const summarizeDay = (args) => summarize({ ...args, system: SYSTEM });

/** 한 주 정리. buildWeekPrompt로 만든 글을 넘긴다. */
export const summarizeWeek = (args) => summarize({ ...args, system: WEEK_SYSTEM });

async function summarize({ apiKey, prompt, system }) {
  let Anthropic;
  try {
    Anthropic = await loadSdk();
  } catch {
    throw new Error('AI 기능을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.');
  }

  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  let response;
  try {
    response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: 'low' },
      // 모델이 요청을 거절하면 서버가 다른 모델로 한 번 더 시도한다.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: prompt }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new Error('API 키가 올바르지 않아요. 설정에서 키를 다시 확인해 주세요.');
    }
    if (err instanceof Anthropic.PermissionDeniedError) {
      throw new Error('이 API 키로는 요청할 권한이 없어요.');
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new Error('요청이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.');
    }
    if (err instanceof Anthropic.APIConnectionError) {
      throw new Error('AI 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
    }
    if (err instanceof Anthropic.APIError) {
      throw new Error(`AI 요청이 실패했어요 (${err.status ?? '오류'}): ${err.message}`);
    }
    throw err;
  }

  if (response.stop_reason === 'refusal') {
    throw new Error('AI가 이 기록의 정리를 거절했어요.');
  }

  const text = response.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim();

  if (!text) throw new Error('AI가 빈 답을 돌려줬어요. 다시 시도해 주세요.');
  return text;
}
