// 브라우저 음성 인식(Web Speech API)을 감싼다. 한 번에 한 문장을 듣는다.

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export const supported = Boolean(Recognition);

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

  let text = '';
  let error = '';
  let cancelled = false;
  let ended = false;

  const end = () => {
    if (ended) return;
    ended = true;
    onEnd({ text: cancelled ? '' : text.trim(), error: cancelled ? 'aborted' : error });
  };

  rec.onresult = (e) => {
    // 안드로이드 크롬은 결과를 누적해서 주기도 하므로 매번 전체를 다시 읽는다.
    text = Array.from(e.results, (r) => r[0].transcript).join('');
    onText?.(text);
  };
  rec.onerror = (e) => {
    error = e.error || 'unknown';
  };
  rec.onend = end;

  try {
    rec.start();
  } catch {
    error = 'start-failed';
    queueMicrotask(end);
  }

  return {
    /** 지금까지 들은 말로 마무리한다. */
    finish() {
      try {
        rec.stop();
      } catch {
        end();
      }
    },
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
