// Trang BTC của CLB (/admin): chọn giải, duyệt đăng ký, xếp trình, bốc thăm, nhập tỷ số, quản lý VĐV.
// Giải EVNICT 2026 (lưu trữ) vẫn quản trị ở /admin-2026 vì dữ liệu nằm ở node gốc /scores, /assign.
import { createStore } from './store.js';
import { ADMIN_UID } from './firebase-config.js';
import { buildView } from './engine.js';
import { buildTtpm16, compareTournaments, TTPM16_FORMAT_ID } from './tournament-builder.js';
import { loadLegacyTournament } from './legacy.js';
import { collectMatchResults, tinhDiemClb } from './club-points.js';
import { esc, load, save } from './util.js';
import { TOURNAMENT_STATUS_LABELS } from './admin-model.js';
import { elementById } from './admin-view.js';
import { createTournamentTab } from './admin-tournament.js';
import { createRegistrationsTab } from './admin-registrations.js';
import { createDrawTab } from './admin-draw.js';
import { createScoresTab } from './admin-scores.js';
import { createPlayersTab } from './admin-players.js';

const TAB_IDS = ['giai', 'dang-ky', 'boc-tham', 'bang-dau', 'nhanh-dau', 'vdv'];
const TABS_NEEDING_TOURNAMENT = new Set(['dang-ky', 'boc-tham', 'bang-dau', 'nhanh-dau']);
const SELECTED_TOURNAMENT_KEY = 'pb-clb-admin-giai';

const showFatal = message => { elementById('fatal').textContent = message; elementById('fatal').hidden = !message; };
const slowLoadTimer = setTimeout(() => showFatal('Chưa tải được Firebase. Kiểm tra mạng hoặc chuyển sang 4G rồi tải lại trang.'), 10000);
let store;
try {
  store = await createStore();
} catch (error) {
  showFatal('Không tải được Firebase. Kiểm tra mạng hoặc chuyển sang 4G rồi tải lại trang.');
  throw error;
} finally {
  clearTimeout(slowLoadTimer);
}
showFatal('');

const appState = {
  club: { players: {}, tournaments: {} },
  legacy: null,
  legacyResults: { scores: {}, overrides: {} },
  user: null,
  isAdmin: false,
  tournamentId: new URLSearchParams(location.search).get('id') || load(SELECTED_TOURNAMENT_KEY, null),
};

// Giải cũ chỉ dùng để tính điểm CLB và gợi ý tên; tải hỏng thì trang vẫn chạy cho giải mới
try {
  appState.legacy = await loadLegacyTournament();
} catch (error) {
  console.warn('Không tải được dữ liệu giải EVNICT 2026', error);
}

// ---------- Dữ liệu suy ra: dựng lại khi dữ liệu hoặc giải đang chọn đổi
let derivedCache = {};
const resetDerivedCache = () => { derivedCache = {}; };

function currentTournament() {
  const tournamentId = appState.tournamentId;
  const giai = tournamentId ? appState.club.tournaments[tournamentId] : null;
  if (!giai?.meta) return null;
  if (derivedCache.tournament?.id === tournamentId) return derivedCache.tournament;
  const entries = giai.entries ?? {};
  const scores = giai.scores ?? {};
  const overrides = giai.overrides ?? {};
  // Khoá `t` theo quy ước của engine/club-points (đối tượng giải cùng cấu trúc tournament.json)
  const tournamentDefinition = buildTtpm16(giai.meta, entries, appState.club.players);
  derivedCache.tournament = {
    id: tournamentId, meta: giai.meta, registrations: giai.registrations ?? {}, review: giai.review ?? {},
    entries, scores, overrides, t: tournamentDefinition, view: buildView(tournamentDefinition, scores, overrides),
  };
  return derivedCache.tournament;
}

// Điểm CLB cộng dồn giải cũ + mọi giải trong /clb (spec §2)
function clubPoints() {
  if (derivedCache.diemTheoVdv) return derivedCache.diemTheoVdv;
  const dsGiai = [];
  const { legacy, legacyResults, club } = appState;
  if (legacy) dsGiai.push({ id: legacy.id, name: legacy.meta.name, date: legacy.meta.date, t: legacy.t, ...legacyResults });
  for (const [tournamentId, giai] of Object.entries(club.tournaments)) {
    if (giai?.meta?.format !== TTPM16_FORMAT_ID) continue;
    dsGiai.push({
      id: tournamentId, name: giai.meta.name, date: giai.meta.date,
      t: buildTtpm16(giai.meta, giai.entries ?? {}, club.players), scores: giai.scores ?? {}, overrides: giai.overrides ?? {},
    });
  }
  derivedCache.diemTheoVdv = tinhDiemClb(collectMatchResults(dsGiai));
  return derivedCache.diemTheoVdv;
}

// ---------- Kết nối, thông báo, ghi dữ liệu
let isOnline = false, hasEverConnected = false, pendingWriteCount = 0;

// SDK web chỉ giữ thao tác chưa gửi trong bộ nhớ tab: mất mạng thì phải giữ trang mở
function renderConnection() {
  const badge = elementById('conn');
  const pendingText = pendingWriteCount ? `, ${pendingWriteCount} thao tác chờ gửi` : '';
  badge.className = `conn ${isOnline || !hasEverConnected ? 'on' : 'off'}`;
  badge.textContent = !hasEverConnected ? 'Đang kết nối…'
    : isOnline ? (pendingWriteCount ? `Đang gửi ${pendingWriteCount} thao tác…` : 'Đã kết nối')
      : `Mất kết nối${pendingText}. Đừng đóng hay tải lại trang`;
}

function showToast(message) {
  const toastElement = elementById('toast');
  toastElement.textContent = message;
  toastElement.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { toastElement.hidden = true; }, 4000);
}

// Mọi thao tác ghi đi qua đây: khoá nút trong lúc ghi, đếm thao tác chờ gửi, báo kết quả.
// Lỗi nghiệp vụ (vd VĐV đã có trong giải) ném từ writeAction cũng hiện thành thông báo.
async function runWrite(triggerButton, writeAction, successMessage) {
  if (!appState.isAdmin) { showToast('Tài khoản này chỉ được xem, không sửa được.'); return false; }
  if (triggerButton) triggerButton.disabled = true;
  pendingWriteCount++;
  renderConnection();
  try {
    await writeAction();
    if (successMessage) showToast(typeof successMessage === 'function' ? successMessage() : successMessage);
    return true;
  } catch (error) {
    showToast(`Không lưu được: ${error.code ?? error.message}`);
    return false;
  } finally {
    pendingWriteCount--;
    renderConnection();
    if (triggerButton?.isConnected) triggerButton.disabled = false;
  }
}

// ---------- Chọn giải
const sortedClubTournaments = () => Object.entries(appState.club.tournaments)
  .filter(([, giai]) => giai?.meta)
  .map(([tournamentId, giai]) => ({ id: tournamentId, ...giai.meta }))
  .sort(compareTournaments);

function ensureSelectedTournament() {
  const dsGiai = sortedClubTournaments();
  if (!dsGiai.some(giai => giai.id === appState.tournamentId)) appState.tournamentId = dsGiai[0]?.id ?? null;
}

function selectTournament(tournamentId) {
  appState.tournamentId = tournamentId;
  save(SELECTED_TOURNAMENT_KEY, tournamentId);
  resetDerivedCache();
  renderPage();
}

function renderTournamentPicker() {
  const picker = elementById('tournament-picker');
  const dsGiai = sortedClubTournaments();
  picker.innerHTML = dsGiai.length
    ? dsGiai.map(giai => `<option value="${esc(giai.id)}"${giai.id === appState.tournamentId ? ' selected' : ''}>${esc(giai.name)} · ${esc(TOURNAMENT_STATUS_LABELS[giai.status] ?? giai.status)}</option>`).join('')
    : '<option value="">Chưa có giải</option>';
  picker.disabled = !dsGiai.length;
  const demoSuffix = store.demo ? '&demo' : '';
  elementById('public-link').href = appState.tournamentId ? `giai.html?id=${encodeURIComponent(appState.tournamentId)}${demoSuffix}` : './';
  elementById('legacy-admin-link').href = store.demo ? 'admin-2026.html?demo' : 'admin-2026.html';
}

// ---------- Tab
const ctx = {
  store, state: appState, currentTournament, clubPoints, runWrite, showToast, selectTournament,
  requestRender: () => renderActiveTab(),
};
const scoresTab = createScoresTab(ctx);
const tabRenderers = {
  giai: createTournamentTab(ctx).render,
  'dang-ky': createRegistrationsTab(ctx).render,
  'boc-tham': createDrawTab(ctx).render,
  'bang-dau': scoresTab.renderGroups,
  'nhanh-dau': scoresTab.renderBracket,
  vdv: createPlayersTab(ctx).render,
};

const activeTabId = () => {
  const hashTab = location.hash.slice(1);
  return TAB_IDS.includes(hashTab) ? hashTab : TAB_IDS[0];
};

// Dữ liệu về (vd có người vừa đăng ký) mà BTC đang gõ dở trong bảng thì chờ rời ô mới vẽ lại, để không mất chữ
let isRenderDeferred = false;
function isTypingInLiveRegion() {
  const focusedElement = document.activeElement;
  return Boolean(focusedElement?.matches?.('input:not([type="radio"]):not([type="checkbox"]), textarea') && focusedElement.closest('[data-rerender]'));
}

function renderActiveTab() {
  if (!appState.user) return;
  if (isTypingInLiveRegion()) { isRenderDeferred = true; return; }
  isRenderDeferred = false;
  const tabId = activeTabId();
  const isMissingTournament = TABS_NEEDING_TOURNAMENT.has(tabId) && !currentTournament();
  elementById('no-tournament').hidden = !isMissingTournament;
  document.querySelectorAll('.view').forEach(viewElement => { viewElement.hidden = isMissingTournament || viewElement.id !== `view-${tabId}`; });
  document.querySelectorAll('.a-tabs a').forEach(tabLink => {
    const isCurrent = tabLink.getAttribute('href') === `#${tabId}`;
    tabLink.classList.toggle('on', isCurrent);
    if (isCurrent) tabLink.setAttribute('aria-current', 'page'); else tabLink.removeAttribute('aria-current');
  });
  if (!isMissingTournament) tabRenderers[tabId]();
}

function renderPage() {
  if (!appState.user) return;
  ensureSelectedTournament();
  renderTournamentPicker();
  elementById('readonly-note').hidden = appState.isAdmin;
  // fieldset disabled khoá mọi nút/ô nhập bên trong: người chỉ xem vẫn đọc được, không bấm ghi được
  document.querySelectorAll('.write-scope').forEach(fieldset => { fieldset.disabled = !appState.isAdmin; });
  renderActiveTab();
}

document.addEventListener('focusout', () => {
  if (isRenderDeferred) setTimeout(renderActiveTab);
});
addEventListener('hashchange', renderActiveTab);
elementById('tournament-picker').addEventListener('change', changeEvent => selectTournament(changeEvent.target.value));

elementById('login-form').addEventListener('submit', async submitEvent => {
  submitEvent.preventDefault();
  const formData = new FormData(submitEvent.target);
  elementById('login-err').textContent = '';
  try { await store.signIn(formData.get('email'), formData.get('password')); } catch (error) {
    elementById('login-err').textContent = `Sai email hoặc mật khẩu (${error.code ?? error.message})`;
  }
});
elementById('logout').onclick = () => store.signOut();
elementById('demo-note').hidden = !store.demo;

store.onAuth(user => {
  appState.user = user;
  // Bản thử không có Firebase Auth: ai đăng nhập cũng là BTC để thử đủ thao tác
  appState.isAdmin = Boolean(user) && (store.demo || user.uid === ADMIN_UID);
  elementById('login').hidden = Boolean(user);
  elementById('panel').hidden = !user;
  elementById('who').textContent = user ? `${user.email ?? ''}${appState.isAdmin ? ' · Ban tổ chức' : ' · chỉ xem'}` : '';
  renderPage();
});
store.onConnection(isConnected => {
  // .info/connected luôn báo false trước: chỉ báo mất kết nối sau khi đã từng kết nối
  if (isConnected) hasEverConnected = true;
  isOnline = isConnected;
  renderConnection();
});
store.onData(rootData => {
  appState.legacyResults = { scores: rootData.scores, overrides: rootData.overrides };
  resetDerivedCache();
  if (activeTabId() === 'vdv') renderActiveTab();
});
store.onClub(club => {
  appState.club = club;
  resetDerivedCache();
  renderPage();
});
