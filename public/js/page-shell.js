// Phần dùng chung của các trang công khai: thanh điều hướng, huy hiệu kết nối/chế độ thử,
// nối store và gom dữ liệu CLB + giải cũ thành một mô hình (club-data.js) mỗi khi có thay đổi.
import { createStore, isDemo } from './store.js';
import { loadLegacyTournament } from './legacy.js';
import { buildClubModel, buildPageHref } from './club-data.js';
import { esc } from './util.js';

// Mạng chặn hoặc treo không báo lỗi: sau ngần này chưa kết nối thì nói rõ, không để "Đang tải…" mãi
export const CONNECT_TIMEOUT_MS = 10000;

const CLUB_CONNECTION_TEXTS = Object.freeze({
  connecting: 'Đang kết nối…',
  online: 'Dữ liệu cập nhật trực tiếp',
  offline: 'Mất kết nối, đang thử lại…',
  unavailable: 'Chưa tải được dữ liệu trực tiếp',
});

const pageParams = () => new URLSearchParams(location.search);
export const hasDemoParam = () => pageParams().has('demo');
export const getPageParam = name => pageParams().get(name) ?? '';
export const pageHref = (page, params = {}, hash = '') => buildPageHref(page, params, { isDemo: hasDemoParam(), hash });

// Link tĩnh trong HTML khai báo data-page-link="index|bxh|…" để được gắn ?demo khi cần
export function setupSiteNav(currentPage) {
  document.querySelectorAll('[data-page-link]').forEach(link => {
    link.href = pageHref(link.dataset.pageLink);
    if (link.dataset.pageLink === currentPage) link.setAttribute('aria-current', 'page');
  });
}

// kind: loading | error | empty — ba trạng thái không có dữ liệu, cùng một kiểu hộp
export function stateBoxHtml(kind, message, actionHtml = '') {
  const role = kind === 'error' ? 'alert' : 'status';
  return `<div class="state-box state-${kind}" role="${role}"><p>${esc(message)}</p>${actionHtml}</div>`;
}

// Firebase báo lại cả /clb mỗi khi có thay đổi nhỏ: chỉ thay nội dung khi HTML thật sự khác,
// để hiệu ứng xuất hiện không chạy lại và ô đang cuộn không bị giật
const renderedHtmlByElement = new WeakMap();
export function setHtmlIfChanged(element, html) {
  if (!element || renderedHtmlByElement.get(element) === html) return false;
  element.innerHTML = html;
  renderedHtmlByElement.set(element, html);
  return true;
}

export const homeLinkHtml =(label = 'Về trang CLB') => `<a class="btn" href="${esc(pageHref('index'))}">${esc(label)}</a>`;

function setConnectionText(text, connectionState) {
  const textElement = document.querySelector('#conn-text');
  if (textElement) textElement.textContent = text;
  if (connectionState) document.body.dataset.conn = connectionState;
}

// Tạo store, bật huy hiệu chế độ thử, theo dõi kết nối. Không tạo được store (CDN bị chặn) thì trả null.
export async function connectStore({ texts = CLUB_CONNECTION_TEXTS, onUnavailable = () => {} } = {}) {
  const connectionTexts = { ...CLUB_CONNECTION_TEXTS, ...texts };
  let isEverConnected = false;
  const markUnavailable = () => { setConnectionText(connectionTexts.unavailable, 'off'); onUnavailable(); };
  const slowTimer = setTimeout(() => { if (!isEverConnected) markUnavailable(); }, CONNECT_TIMEOUT_MS);
  try {
    const store = await createStore();
    const demoBadge = document.querySelector('#demo-badge');
    if (demoBadge) demoBadge.hidden = !isDemo();
    // .info/connected luôn báo false trước: chỉ báo mất kết nối sau khi đã từng kết nối
    store.onConnection(isOnline => {
      if (isOnline) { isEverConnected = true; clearTimeout(slowTimer); }
      if (isEverConnected) setConnectionText(isOnline ? connectionTexts.online : connectionTexts.offline, isOnline ? 'on' : 'off');
    });
    return store;
  } catch (error) {
    console.error(error);
    clearTimeout(slowTimer);
    markUnavailable();
    return null;
  }
}

// Gọi onChange(trạngThái) mỗi khi giải cũ (file tĩnh), tỷ số giải cũ (/scores) hoặc /clb thay đổi.
// trạngThái.isReady: đủ dữ liệu để vẽ bảng điểm không bị nhảy số; isUnavailable: quá hạn chờ Firebase.
// Trả Promise của store (null nếu không tạo được) cho trang cần ghi (đăng ký).
export function watchClubData(onChange, { isLegacyScoresNeeded = true } = {}) {
  const current = { legacy: null, isLegacyFailed: false, legacyScores: null, club: null, isUnavailable: false };
  const emit = () => {
    const isLegacySettled = Boolean(current.legacy) || current.isLegacyFailed;
    const isScoresSettled = !isLegacyScoresNeeded || current.legacyScores !== null;
    onChange({
      ...current,
      isClubLoaded: current.club !== null,
      isReady: current.club !== null && isLegacySettled && isScoresSettled,
      model: buildClubModel({ legacy: current.legacy, legacyScores: current.legacyScores, club: current.club }),
    });
  };
  loadLegacyTournament()
    .then(legacy => { current.legacy = legacy; emit(); })
    .catch(error => { console.error(error); current.isLegacyFailed = true; emit(); });
  return connectStore({ onUnavailable: () => { current.isUnavailable = current.club === null; emit(); } }).then(store => {
    if (!store) return null;
    if (isLegacyScoresNeeded) store.onData(data => { current.legacyScores = { scores: data.scores, overrides: data.overrides }; emit(); });
    store.onClub(club => { current.club = club; current.isUnavailable = false; emit(); });
    return store;
  });
}
