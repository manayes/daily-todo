// 브라우저 음성 인식(Web Speech API)을 감싼다.
//
// 인식기는 말이 잠깐 끊기면 한 구간을 끝내 버린다. 그래서 구간이 끝날 때마다
// 다시 듣기 시작해 이어 붙이고, 말이 없는 채로 SILENCE_MS가 지나면 마무리한다.

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export const supported = Boolean(Recognition);

/** 말한 뒤 이만큼 조용하면 다 말한 것으로 본다. */
const SILENCE_MS = 3000;

/** 다시 들어 봐야 소용없는 오류 */
const FATAL = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network']);

/**
 * 듣기를 시작한다.
 * @param {{ onText?: (text: string) => void, onEnd: (result: { text: string, error: string }) => void }} handlers
 * @returns {{ finish: () => void, cancel: () => void }}
 */
export function listen({ onText, onEnd }) {
  const rec = new Recognition();
  rec.lang = 'ko-KR';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  const parts = []; // 끝난 구간들
  let current = ''; // 지금 듣는 구간
  let error = '';
  let cancelled = false;
  let stopping = false;
  let ended = false;
  let silenceTimer = 0;

  const fullText = () => [...parts, current.trim()].filter(Boolean).join(' ');

  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(silenceTimer);
    const text = cancelled ? '' : fullText();
    // 들은 말이 있으면 뒤늦은 '말 없음' 오류는 알릴 필요가 없다.
    onEnd({ text, error: cancelled ? 'aborted' : text ? '' : error });
  };

  const stop = () => {
    stopping = true;
    clearTimeout(silenceTimer);
    try {
      rec.stop();
    } catch {
      end();
    }
  };

  rec.onresult = (e) => {
    clearTimeout(silenceTimer);
    // 안드로이드 크롬은 결과를 누적해서 주기도 하므로 매번 구간 전체를 다시 읽는다.
    current = Array.from(e.results, (r) => r[0].transcript).join('');
    onText?.(fullText());
  };
  rec.onerror = (e) => {
    error = e.error || 'unknown';
  };
  rec.onend = () => {
    const heard = Boolean(current.trim());
    if (heard) parts.push(current.trim());
    current = '';

    // 끝내는 중이거나, 더 들을 수 없거나, 이번 구간에 아무 말도 없었으면 여기서 마친다.
    if (cancelled || stopping || FATAL.has(error) || !heard) {
      end();
      return;
    }

    // 말이 잠깐 끊긴 것일 수 있으니 이어서 듣는다.
    error = '';
    try {
      rec.start();
    } catch {
      end();
      return;
    }
    silenceTimer = setTimeout(stop, SILENCE_MS);
  };

  try {
    rec.start();
  } catch {
    error = 'start-failed';
    queueMicrotask(end);
  }

  return {
    /** 지금까지 들은 말로 마무리한다. */
    finish: stop,
    /** 들은 말을 버린다. */
    cancel() {
      cancelled = true;
      try {
        rec.abort();
      } catch {
        end();
      }
    },
  };
}

export function errorMessage(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return '마이크 권한이 필요해요. 마이크 버튼을 눌러 허용해 주세요.';
    case 'no-speech':
      return '들린 말이 없어요.';
    case 'audio-capture':
      return '마이크를 찾지 못했어요.';
    case 'network':
      return '음성 인식 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.';
    case 'aborted':
      return '';
    default:
      return '음성 인식을 시작하지 못했어요.';
  }
}
