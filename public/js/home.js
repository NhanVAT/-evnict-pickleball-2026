// Trang chủ CLB: danh sách giải (giải cũ + /clb, trừ bản nháp) và top 10 điểm CLB.
import { esc } from './util.js';
import { LEGACY_TOURNAMENT_ID } from './legacy.js';
import { TOURNAMENT_STATUS } from './club-data.js';
import { setupSiteNav, watchClubData, pageHref, stateBoxHtml } from './page-shell.js';
import { leaderboardTableHtml, statusBadgeHtml, CLUB_POINTS_RULE } from './club-render.js';

const TOP_POINTS_SIZE = 10;
// Link chia sẻ của trang giải cũ (/#groups, /#bracket…) vẫn mở đúng giải EVNICT 2026
const LEGACY_HASHES = ['home', 'groups', 'bracket', 'schedule', 'standings'];

const legacyHash = location.hash.slice(1);
if (LEGACY_HASHES.includes(legacyHash)) {
  location.replace(pageHref('giai', { id: LEGACY_TOURNAMENT_ID }, legacyHash));
}

const $ = selector => document.querySelector(selector);

function registrationProgressHtml(giai) {
  const capacity = giai.meta.capacity;
  if (!capacity) return `<p class="t-reg-text">${giai.registrationCount} người đã đăng ký</p>`;
  const phanTram = Math.min(100, (giai.registrationCount / capacity) * 100);
  return `<div class="progress t-progress"><div class="bar"><i style="width:${phanTram}%"></i></div>
    <span><b>${giai.registrationCount}</b>/${capacity} đã đăng ký</span></div>`;
}

function tournamentCardHtml(giai) {
  const { meta } = giai;
  const isRegistrationOpen = meta.status === TOURNAMENT_STATUS.REGISTRATION;
  const isBeforePlay = isRegistrationOpen || meta.status === TOURNAMENT_STATUS.CLOSED;
  const viewHref = pageHref('giai', { id: giai.id });
  return `<article class="t-card st-${esc(meta.status)}">
    <header>${statusBadgeHtml(meta.status)}${giai.isLegacy ? '<span class="t-tag">Lưu trữ</span>' : ''}</header>
    <h3><a href="${esc(viewHref)}">${esc(meta.name)}</a></h3>
    <p class="t-meta">${[meta.dateText, meta.hours, meta.venue].filter(Boolean).map(text => `<span>${esc(text)}</span>`).join('')}</p>
    ${isBeforePlay && !giai.isLegacy ? registrationProgressHtml(giai) : ''}
    <div class="t-actions">
      ${isRegistrationOpen ? `<a class="btn cta" href="${esc(pageHref('dangKy', { id: giai.id }))}">Đăng ký</a>` : ''}
      <a class="btn" href="${esc(viewHref)}">${isBeforePlay ? 'Xem giải, danh sách' : 'Xem giải'}</a>
    </div>
  </article>`;
}

function renderTournaments(snapshot) {
  const { tournaments } = snapshot.model;
  const listElement = $('#tournament-list');
  if (!snapshot.isClubLoaded && !snapshot.isUnavailable && !tournaments.length) {
    listElement.innerHTML = stateBoxHtml('loading', 'Đang tải danh sách giải…');
    return;
  }
  // Không nối được Firebase vẫn hiện giải cũ (file tĩnh), kèm lời báo giải mới chưa tải được
  const unavailableHtml = snapshot.isUnavailable
    ? stateBoxHtml('error', 'Chưa tải được các giải mới của CLB (mạng chậm hoặc bị chặn). Trang sẽ tự cập nhật khi kết nối được.') : '';
  if (!tournaments.length) {
    listElement.innerHTML = unavailableHtml || stateBoxHtml('empty', 'CLB chưa có giải nào.');
    return;
  }
  listElement.innerHTML = `${unavailableHtml}<div class="t-grid">${tournaments.map(tournamentCardHtml).join('')}</div>`;
}

function renderTopPoints(snapshot) {
  const topElement = $('#top-points');
  if (!snapshot.isReady) {
    topElement.innerHTML = snapshot.isUnavailable
      ? stateBoxHtml('error', 'Chưa tải được điểm CLB (mạng chậm hoặc bị chặn).')
      : stateBoxHtml('loading', 'Đang tính điểm CLB…');
    return;
  }
  const dsTop = snapshot.model.bangXepHang.slice(0, TOP_POINTS_SIZE);
  if (!dsTop.length) {
    topElement.innerHTML = stateBoxHtml('empty', 'Chưa có trận đôi nào kết thúc để tính điểm.');
    return;
  }
  topElement.innerHTML = `${leaderboardTableHtml(dsTop, { isCompact: true })}
    <p class="muted small">${esc(CLUB_POINTS_RULE)}</p>
    <p><a class="btn" href="${esc(pageHref('bxh'))}">Xem bảng điểm đầy đủ</a></p>`;
}

setupSiteNav('index');
watchClubData(snapshot => {
  renderTournaments(snapshot);
  renderTopPoints(snapshot);
});
