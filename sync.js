// Google 로그인과 Firestore 동기화.
//
// 기록의 원본은 항상 이 기기의 localStorage에 있고, 로그인하면 Firestore의
// users/{uid}/items, users/{uid}/summaries 에 같은 내용을 맞춰 둔다.
// "마지막으로 클라우드와 맞춘 상태"를 따로 기억해 두었다가, 그 뒤로 이 기기에서
// 바뀐 것만 올린다. 그래서 오프라인이거나 SDK를 못 불러온 동안 바뀐 것도
// 다음에 연결될 때 올라간다.

import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const STATE_KEY = 'todo-app.sync.v1';
const KINDS = ['items', 'summaries'];

export const configured = Boolean(firebaseConfig);

let fb = null; // 불러온 SDK 함수들
let auth = null;
let db = null;
let user = null;
let starting = null;
let unsubscribers = [];
let handlers = {
  getLocal: () => ({}),
  onRemote() {},
  onStatus() {},
};

// { uid, items: {id: json} | null, summaries: {day: json} | null }
// null은 "이 계정과 아직 한 번도 맞춘 적 없음"을 뜻한다.
let state = loadState();

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATE_KEY));
    if (raw && typeof raw.uid === 'string') {
      return { uid: raw.uid, items: raw.items || null, summaries: raw.summaries || null };
    }
  } catch {
    // 아래 기본값
  }
  return { uid: null, items: null, summaries: null };
}

function saveState() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // 무시
  }
}

/** 키 순서와 무관하게 같은 내용이면 같은 문자열이 되게 한다. */
const canonical = (value) => JSON.stringify(value, Object.keys(value).sort());

const docRef = (kind, key) => fb.doc(db, 'users', user.uid, kind, key);

function status(extra = {}) {
  handlers.onStatus({
    configured,
    ready: Boolean(db),
    user: user ? { name: user.displayName || '', email: user.email || '' } : null,
    // SDK를 아직 못 불러왔어도 이전에 로그인해 둔 기기인지
    remembered: Boolean(state.uid),
    ...extra,
  });
}

function report(err) {
  console.warn('[sync]', err);
  status({ error: err?.code || err?.message || 'unknown' });
}

// ---------- 올리기 ----------

/**
 * 이 기기의 현재 상태를 받아, 마지막으로 맞춘 상태와 다른 것만 올린다.
 * @param {'items'|'summaries'} kind
 * @param {Record<string, object>} local
 */
export function push(kind, local) {
  if (!user || !db) return; // 연결 전: 바뀐 내용은 다음 연결 때 올라간다
  const known = state[kind];
  if (!known) return; // 첫 맞춤 전: 첫 내려받기 때 합쳐진다

  for (const [key, value] of Object.entries(local)) {
    const json = canonical(value);
    if (known[key] === json) continue;
    known[key] = json;
    fb.setDoc(docRef(kind, key), value).catch(report);
  }
  for (const key of Object.keys(known)) {
    if (key in local) continue;
    delete known[key];
    fb.deleteDoc(docRef(kind, key)).catch(report);
  }
  saveState();
}

// ---------- 내려받기 ----------

function subscribe(kind) {
  const col = fb.collection(db, 'users', user.uid, kind);

  return fb.onSnapshot(
    col,
    (snap) => {
      const known = state[kind];
      const remote = {};
      snap.forEach((d) => {
        remote[d.id] = d.data();
      });

      // 서버에 닿기 전의 빈 캐시를 "전부 지워졌다"로 받아들이지 않는다.
      if (known && snap.metadata.fromCache && snap.empty && Object.keys(known).length > 0) return;

      if (!known) {
        // 이 계정과 처음 맞출 때: 이 기기에만 있는 기록을 올려서 합친다.
        for (const [key, value] of Object.entries(handlers.getLocal(kind))) {
          if (key in remote) continue;
          remote[key] = value;
          fb.setDoc(docRef(kind, key), value).catch(report);
        }
      }

      state[kind] = Object.fromEntries(Object.entries(remote).map(([k, v]) => [k, canonical(v)]));
      saveState();
      handlers.onRemote(kind, remote);
      status({ syncedAt: snap.metadata.fromCache ? null : Date.now() });
    },
    report
  );
}

function onUser(next) {
  for (const stop of unsubscribers) stop();
  unsubscribers = [];
  user = next;

  if (!user) {
    status();
    return;
  }

  if (state.uid !== user.uid) {
    state = { uid: user.uid, items: null, summaries: null };
    saveState();
  }

  for (const kind of KINDS) {
    // 연결이 없던 동안 이 기기에서 바뀐 것을 먼저 올린 뒤에 받기 시작한다.
    push(kind, handlers.getLocal(kind));
    unsubscribers.push(subscribe(kind));
  }
  status();
}

// ---------- 시작 · 로그인 ----------

async function load() {
  const [appMod, authMod, storeMod] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-firestore.js`),
  ]);

  const app = appMod.initializeApp(firebaseConfig);
  auth = authMod.getAuth(app);
  try {
    // 오프라인에서도 쌓아 두었다가 올리도록 기기에 캐시를 둔다.
    db = storeMod.initializeFirestore(app, {
      localCache: storeMod.persistentLocalCache({
        tabManager: storeMod.persistentMultipleTabManager(),
      }),
    });
  } catch {
    db = storeMod.getFirestore(app);
  }

  fb = { ...authMod, ...storeMod };
  fb.onAuthStateChanged(auth, onUser);
}

/**
 * @param {{
 *   getLocal: (kind: string) => Record<string, object>,
 *   onRemote: (kind: string, remote: Record<string, object>) => void,
 *   onStatus: (status: object) => void,
 * }} h
 */
export function start(h) {
  if (h) handlers = { ...handlers, ...h };
  if (!configured) {
    status();
    return Promise.resolve(false);
  }
  if (!starting) {
    starting = load().then(
      () => true,
      (err) => {
        // 보통은 오프라인이라 SDK를 못 받은 경우. 연결되면 다시 시도한다.
        starting = null;
        status({ offline: true });
        window.addEventListener('online', () => start(), { once: true });
        console.warn('[sync] load failed', err);
        return false;
      }
    );
  }
  return starting;
}

export async function signIn() {
  if (!(await start())) throw new Error('인터넷에 연결된 뒤에 다시 시도해 주세요.');

  const provider = new fb.GoogleAuthProvider();
  try {
    await fb.signInWithPopup(auth, provider);
  } catch (err) {
    switch (err?.code) {
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
      case 'auth/user-cancelled':
        return; // 사용자가 닫음
      case 'auth/popup-blocked':
      case 'auth/operation-not-supported-in-this-environment':
        await fb.signInWithRedirect(auth, provider); // 팝업이 막힌 환경
        return;
      case 'auth/unauthorized-domain':
        throw new Error('이 주소는 로그인이 허용되지 않았어요. Firebase의 승인된 도메인을 확인해 주세요.');
      case 'auth/network-request-failed':
        throw new Error('인터넷 연결을 확인해 주세요.');
      default:
        throw new Error(`로그인하지 못했어요 (${err?.code || '알 수 없는 오류'}).`);
    }
  }
}

/** 로그아웃한다. 이 기기에 있는 기록은 그대로 남는다. */
export async function signOutUser() {
  if (!auth) return;
  await fb.signOut(auth);
  state = { uid: null, items: null, summaries: null };
  saveState();
  status();
}
