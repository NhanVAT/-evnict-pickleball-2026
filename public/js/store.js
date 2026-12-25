import { firebaseConfig, FIREBASE_SDK } from './firebase-config.js';
import { DEMO_TTPM_TOURNAMENT_ID, buildDemoTtpmTournament } from './demo-seed.js';

export const isDemo = () => new URLSearchParams(location.search).has('demo') || !firebaseConfig.apiKey;

export function createStore() {
  return isDemo() ? Promise.resolve(createDemoStore()) : createFirebaseStore();
}

const clubSnapshotOf = clb => ({ players: clb?.players ?? {}, tournaments: clb?.tournaments ?? {} });

// Firebase bỏ mọi giá trị null khi ghi; bản demo làm giống để dữ liệu hai bên cùng hình dạng
function withoutNulls(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
  const cleaned = {};
  for (const [key, child] of Object.entries(value)) {
    if (child !== null && child !== undefined) cleaned[key] = withoutNulls(child);
  }
  return cleaned;
}

function setAtPath(root, segments, value) {
  const [head, ...rest] = segments;
  if (!rest.length) {
    const cleaned = withoutNulls(value);
    const isEmpty = cleaned === null || cleaned === undefined || (typeof cleaned === 'object' && !Object.keys(cleaned).length);
    if (isEmpty) delete root[head]; else root[head] = cleaned;
    return;
  }
  if (typeof root[head] !== 'object' || root[head] === null) root[head] = {};
  setAtPath(root[head], rest, value);
  // Node rỗng biến mất như trên Firebase
  if (!Object.keys(root[head]).length) delete root[head];
}

// Áp multi-path update kiểu Firebase (`{ 'players/x': {...}, 'tournaments/y/review/z': null }`) lên object
export function applyPathUpdates(root, updates) {
  for (const [path, value] of Object.entries(updates ?? {})) {
    const segments = path.split('/').filter(Boolean);
    if (segments.length) setAtPath(root, segments, value);
  }
  return root;
}

// Mã tăng dần theo thời gian như push id của Firebase, để sắp theo thứ tự tạo
let demoPushSequence = 0;
const demoPushId = () => `-d${Date.now().toString(36)}${(demoPushSequence++).toString(36).padStart(4, '0')}${Math.random().toString(36).slice(2, 6)}`;

// Chế độ thử: localStorage, đồng bộ giữa các tab bằng sự kiện storage
function createDemoStore() {
  const KEY = 'pb-demo-db';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
  const snapshot = () => { const v = read(); return { scores: v.scores ?? {}, overrides: v.overrides ?? {}, assign: v.assign ?? {} }; };
  const dataCbs = new Set(), authCbs = new Set(), clubCbs = new Set();
  let user = null;
  const emit = () => {
    const dataSnapshot = snapshot(); dataCbs.forEach(cb => cb(dataSnapshot));
    const club = clubSnapshotOf(read().clb); clubCbs.forEach(cb => cb(club));
  };
  const write = fn => {
    const v = read(); fn(v);
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* bỏ qua */ }
    emit();
    return Promise.resolve();
  };
  const writeClub = updates => write(db => { db.clb ??= {}; applyPathUpdates(db.clb, updates); });
  addEventListener('storage', e => { if (e.key === KEY) emit(); });

  // ?demo&seed=ttpm: chỉ sinh khi chưa có, để tải lại trang không xoá công đã thao tác
  const isSeedTtpm = new URLSearchParams(location.search).get('seed') === 'ttpm';
  if (isSeedTtpm && !read().clb?.tournaments?.[DEMO_TTPM_TOURNAMENT_ID]) {
    writeClub({ [`tournaments/${DEMO_TTPM_TOURNAMENT_ID}`]: buildDemoTtpmTournament(Date.now()) });
  }

  const setUser = u => { user = u; authCbs.forEach(cb => cb(user)); return Promise.resolve(); };
  return {
    demo: true,
    onData(cb) { dataCbs.add(cb); cb(snapshot()); },
    onConnection(cb) { cb(true); },
    onAuth(cb) { authCbs.add(cb); cb(user); },
    signIn: email => setUser({ email: email || 'demo@local', uid: null }),
    signOut: () => setUser(null),
    setScore: (id, v) => write(db => {
      db.scores ??= {};
      if (v) db.scores[id] = { ...v, updatedAt: Date.now() }; else delete db.scores[id];
    }),
    setOverride: (ev, g, order) => write(db => {
      db.overrides ??= {}; db.overrides[ev] ??= {};
      if (order) db.overrides[ev][g] = order; else delete db.overrides[ev][g];
    }),
    // changes = { matchId: uid | null }
    setAssign: changes => write(db => {
      db.assign ??= {};
      for (const [id, uid] of Object.entries(changes)) { if (uid) db.assign[id] = uid; else delete db.assign[id]; }
    }),
    serverTimestamp: () => Date.now(),
    onClub(cb) { clubCbs.add(cb); cb(clubSnapshotOf(read().clb)); },
    clubUpdate: updates => writeClub(updates),
    clubPush(path, value) {
      const pushId = demoPushId();
      const record = { ...value, createdAt: value?.createdAt ?? Date.now() };
      return writeClub({ [`${path}/${pushId}`]: record }).then(() => pushId);
    },
    clubSetScore: (tournamentId, matchId, value) => writeClub({
      [`tournaments/${tournamentId}/scores/${matchId}`]: value ? { ...value, updatedAt: Date.now() } : null,
    }),
    clubSetOverride: (tournamentId, eventId, group, order) => writeClub({
      [`tournaments/${tournamentId}/overrides/${eventId}/${group}`]: order ?? null,
    }),
  };
}

async function createFirebaseStore() {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK}`;
  const [{ initializeApp }, dbm] = await Promise.all([
    import(`${base}/firebase-app.js`), import(`${base}/firebase-database.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  const db = dbm.getDatabase(app);
  // Chỉ trang admin mới cần Auth, nạp khi dùng tới
  let authP;
  const auth = () => (authP ??= import(`${base}/firebase-auth.js`).then(m => ({ m, a: m.getAuth(app) })));
  const clubRef = path => dbm.ref(db, path ? `clb/${path}` : 'clb');
  return {
    demo: false,
    onData(cb) {
      dbm.onValue(dbm.ref(db), s => {
        const v = s.val() ?? {};
        cb({ scores: v.scores ?? {}, overrides: v.overrides ?? {}, assign: v.assign ?? {} });
      });
    },
    onConnection(cb) { dbm.onValue(dbm.ref(db, '.info/connected'), s => cb(s.val() === true)); },
    async onAuth(cb) { const { m, a } = await auth(); m.onAuthStateChanged(a, cb); },
    async signIn(email, pw) { const { m, a } = await auth(); await m.signInWithEmailAndPassword(a, email, pw); },
    async signOut() { const { m, a } = await auth(); await m.signOut(a); },
    setScore(id, v) {
      const r = dbm.ref(db, `scores/${id}`);
      return v ? dbm.set(r, { ...v, updatedAt: dbm.serverTimestamp() }) : dbm.remove(r);
    },
    setOverride(ev, g, order) {
      const r = dbm.ref(db, `overrides/${ev}/${g}`);
      return order ? dbm.set(r, order) : dbm.remove(r);
    },
    // changes = { matchId: uid | null }; null xoá phân công
    setAssign(changes) { return dbm.update(dbm.ref(db, 'assign'), changes); },
    // Luật /clb buộc createdAt === now: dùng giá trị này thay cho Date.now() khi ghi
    serverTimestamp: () => dbm.serverTimestamp(),
    onClub(cb) { dbm.onValue(clubRef(), snap => cb(clubSnapshotOf(snap.val()))); },
    // Khoá tương đối với /clb, vd { 'players/vdv-a01': {...}, 'tournaments/ttpm-2026/review/-abc': {...} }
    clubUpdate(updates) { return dbm.update(clubRef(), updates); },
    async clubPush(path, value) {
      const pushRef = dbm.push(clubRef(path));
      await dbm.set(pushRef, { ...value, createdAt: value?.createdAt ?? dbm.serverTimestamp() });
      return pushRef.key;
    },
    clubSetScore(tournamentId, matchId, value) {
      const scoreRef = clubRef(`tournaments/${tournamentId}/scores/${matchId}`);
      return value ? dbm.set(scoreRef, { ...value, updatedAt: dbm.serverTimestamp() }) : dbm.remove(scoreRef);
    },
    clubSetOverride(tournamentId, eventId, group, order) {
      const overrideRef = clubRef(`tournaments/${tournamentId}/overrides/${eventId}/${group}`);
      return order ? dbm.set(overrideRef, order) : dbm.remove(overrideRef);
    },
  };
}
