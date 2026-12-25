// Trang chủ CLB: khối giải nổi bật (đếm ngược, tiến độ đăng ký), dải số liệu CLB, danh sách giải
// (giải cũ + /clb, trừ bản nháp) và xem trước bảng điểm CLB (bục top 3, hạng 4–10).
import { esc } from './util.js';
import { LEGACY_TOURNAMENT_ID } from './legacy.js';
import { TOURNAMENT_STATUS } from './club-data.js';
import { countdownParts, dateBadgeParts, pickFeaturedTournament, summarizeClub, tournamentStartMs } from './club-display.js';
import { setupSiteNav, watchClubData, pageHref, stateBoxHtml, setHtmlIfChanged } from './page-shell.js';
import {
  leaderboardListHtml, podiumHtml, statusBadgeHtml, iconHtml, registrationProgressHtml, tournamentMetaListHtml, CLUB_POINTS_RULE,
} from './club-render.js';

const TOP_POINTS_SIZE = 10;
const PODIUM_SIZE = 3;
const COUNTDOWN_TICK_MS = 1000;
// Link chia sẻ của trang giải cũ (/#groups, /#bracket…) vẫn mở đúng giải EVNICT 2026
const LEGACY_HASHES = ['home', 'groups', 'bracket', 'schedule', 'standings'];
const COUNTDOWN_UNITS = [['ngay', 'Ngày'], ['gio', 'Giờ'], ['phut', 'Phút'], ['giay', 'Giây']];

const legacyHash = location.hash.slice(1);
if (LEGACY_HASHES.includes(legacyHash)) {
  location.replace(pageHref('giai', { id: LEGACY_TOURNAMENT_ID }, legacyHash));
}

const $ = selector => document.querySelector(selector);
const numberFormat = new Intl.NumberFormat('vi-VN');

// ---------- Khối giải nổi bật trong hero
function countdownHtml(meta) {
  const startMs = tournamentStartMs(meta);
  if (startMs === null) return '';
  return `<div class="countdown" id="countdown" data-target-ms="${startMs}" role="timer" aria-label="Thời gian còn lại tới giờ thi đấu">
    ${COUNTDOWN_UNITS.map(([unit, label]) => `<div class="cd-cell"><b data-unit="${unit}">--</b><span>${label}</span></div>`).join('')}
    <p class="cd-done" hidden>Đã tới giờ thi đấu</p>
  </div>`;
}

function featuredActionsHtml(giai) {
  const viewHref = pageHref('giai', { id: giai.id });
  const status = giai.meta.status;
  if (status === TOURNAMENT_STATUS.LIVE) {
    return `<a class="btn cta big" href="${esc(viewHref)}">Xem tỷ số trực tiếp ${iconHtml('arrow')}</a>`;
  }
  const listHref = pageHref('giai', { id: giai.id }, 'list');
  const registerHtml = status === TOURNAMENT_STATUS.REGISTRATION
    ? `<a class="btn cta big" href="${esc(pageHref('dangKy', { id: giai.id }))}">Đăng ký ngay ${iconHtml('arrow')}</a>` : '';
  return `${registerHtml}<a class="btn btn-soft${registerHtml ? '' : ' big'}" href="${esc(listHref)}">Xem danh sách</a>`;
}

function featuredHtml(giai) {
  const { meta } = giai;
  const isLive = meta.status === TOURNAMENT_STATUS.LIVE;
  return `<article class="feature-card st-${esc(meta.status)}">
    <div class="feature-top">${statusBadgeHtml(meta.status)}<span class="feature-eyebrow">${isLive ? 'Đang diễn ra' : 'Giải sắp tới'}</span></div>
    <h2 class="feature-name"><a href="${esc(pageHref('giai', { id: giai.id }))}">${esc(meta.name)}</a></h2>
    ${tournamentMetaListHtml(meta, 'feature-meta')}
    ${isLive ? '<p class="live-banner"><i aria-hidden="true"></i>Các trận đang diễn ra trên sân</p>' : countdownHtml(meta)}
    ${isLive ? '' : registrationProgressHtml(giai.registrationCount, giai.meta.capacity)}
    <div class="feature-actions">${featuredActionsHtml(giai)}</div>
  </article>`;
}

function emptyFeatureHtml() {
  return `<article class="feature-card is-empty">
    <span class="feature-empty-icon">${iconHtml('trophy')}</span>
    <h2 class="feature-name">Chưa có giải sắp tới</h2>
    <p class="muted">Ban tổ chức sẽ mở đăng ký giải mới tại đây. Trong lúc chờ, xem thứ hạng điểm CLB.</p>
    <div class="feature-actions"><a class="btn btn-soft big" href="${esc(pageHref('bxh'))}">Xem bảng điểm CLB</a></div>
  </article>`;
}

const skeletonFeatureHtml = () => `<div class="feature-card is-skeleton" role="status" aria-label="Đang tải giải sắp tới">
  <span class="sk sk-pill"></span><span class="sk sk-title"></span><span class="sk sk-line"></span><span class="sk sk-line short"></span><span class="sk sk-block"></span></div>`;

function renderFeatured(snapshot) {
  const featuredElement = $('#featured');
  const { tournaments } = snapshot.model;
  if (!snapshot.isClubLoaded) {
    // Mất kết nối thì bỏ khung chờ, hero vẫn đủ đẹp với phần chữ
    setHtmlIfChanged(featuredElement, snapshot.isUnavailable ? '' : skeletonFeatureHtml());
    return;
  }
  const giaiNoiBat = pickFeaturedTournament(tournaments);
  if (setHtmlIfChanged(featuredElement, giaiNoiBat ? featuredHtml(giaiNoiBat) : emptyFeatureHtml())) updateCountdown();
}

const padTwoDigits = value => String(value).padStart(2, '0');

// Chỉ đổi chữ số trong ô đếm ngược, không vẽ lại khối, để HTML của khối giữ nguyên giữa các lần dữ liệu đổi
function updateCountdown() {
  const countdownElement = $('#countdown');
  if (!countdownElement) return;
  const parts = countdownParts(Number(countdownElement.dataset.targetMs), Date.now());
  countdownElement.classList.toggle('is-past', parts.isPast);
  countdownElement.querySelector('.cd-done').hidden = !parts.isPast;
  for (const [unit] of COUNTDOWN_UNITS) {
    countdownElement.querySelector(`[data-unit="${unit}"]`).textContent = unit === 'ngay' ? String(parts[unit]) : padTwoDigits(parts[unit]);
  }
}

// ---------- Dải số liệu CLB
function renderStats(snapshot) {
  const thongKe = snapshot.isReady ? summarizeClub(snapshot.model) : null;
  const valueOf = value => (thongKe ? numberFormat.format(value) : '–');
  const dsOThongKe = [
    ['users', 'Vận động viên', thongKe?.soVdv],
    ['trophy', 'Giải đấu', thongKe?.soGiai],
    ['paddle', 'Trận đã tính điểm', thongKe?.soTranDaDau],
    ['chart', 'Điểm CLB đã trao', thongKe?.tongDiemDaTrao],
  ];
  setHtmlIfChanged($('#club-stats'), dsOThongKe.map(([iconName, label, value]) => `<div class="stat-card${thongKe ? '' : ' is-loading'}">
      <span class="stat-icon">${iconHtml(iconName)}</span>
      <span class="stat-number">${valueOf(value)}</span><span class="stat-caption">${esc(label)}</span></div>`).join(''));
}

// ---------- Danh sách giải
function dateBadgeHtml(meta) {
  const parts = dateBadgeParts(meta.date);
  if (!parts) return `<div class="t-date is-unknown" aria-hidden="true">${iconHtml('calendar')}</div>`;
  return `<div class="t-date" aria-hidden="true"><span class="t-day">${esc(parts.ngay)}</span><span class="t-month">${esc(parts.thang)}</span><span class="t-year">${esc(parts.nam)}</span></div>`;
}

function tournamentCardHtml(giai) {
  const { meta } = giai;
  const isRegistrationOpen = meta.status === TOURNAMENT_STATUS.REGISTRATION;
  const isBeforePlay = isRegistrationOpen || meta.status === TOURNAMENT_STATUS.CLOSED;
  const viewHref = pageHref('giai', { id: giai.id });
  return `<article class="t-card st-${esc(meta.status)}">
    ${dateBadgeHtml(meta)}
    <div class="t-body">
      <header>${statusBadgeHtml(meta.status)}${giai.isLegacy ? '<span class="t-tag">Lưu trữ</span>' : ''}</header>
      <h3><a href="${esc(viewHref)}">${esc(meta.name)}</a></h3>
      ${tournamentMetaListHtml(meta, 't-meta')}
      ${isBeforePlay && !giai.isLegacy ? registrationProgressHtml(giai.registrationCount, giai.meta.capacity) : ''}
      <div class="t-actions">
        ${isRegistrationOpen ? `<a class="btn cta" href="${esc(pageHref('dangKy', { id: giai.id }))}">Đăng ký</a>` : ''}
        <a class="btn btn-soft" href="${esc(viewHref)}">${isBeforePlay ? 'Xem giải, danh sách' : 'Xem giải'} ${iconHtml('arrow')}</a>
      </div>
    </div>
  </article>`;
}

function renderTournaments(snapshot) {
  const { tournaments } = snapshot.model;
  const listElement = $('#tournament-list');
  if (!snapshot.isClubLoaded && !snapshot.isUnavailable && !tournaments.length) {
    setHtmlIfChanged(listElement, stateBoxHtml('loading', 'Đang tải danh sách giải…'));
    return;
  }
  // Không nối được Firebase vẫn hiện giải cũ (file tĩnh), kèm lời báo giải mới chưa tải được
  const unavailableHtml = snapshot.isUnavailable
    ? stateBoxHtml('error', 'Chưa tải được các giải mới của CLB (mạng chậm hoặc bị chặn). Trang sẽ tự cập nhật khi kết nối được.') : '';
  if (!tournaments.length) {
    setHtmlIfChanged(listElement, unavailableHtml || stateBoxHtml('empty', 'CLB chưa có giải nào.'));
    return;
  }
  setHtmlIfChanged(listElement, `${unavailableHtml}<div class="t-grid">${tournaments.map(tournamentCardHtml).join('')}</div>`);
}

// ---------- Xem trước bảng điểm
function renderTopPoints(snapshot) {
  const topElement = $('#top-points');
  if (!snapshot.isReady) {
    setHtmlIfChanged(topElement, snapshot.isUnavailable
      ? stateBoxHtml('error', 'Chưa tải được điểm CLB (mạng chậm hoặc bị chặn).')
      : stateBoxHtml('loading', 'Đang tính điểm CLB…'));
    return;
  }
  const dsTop = snapshot.model.bangXepHang.slice(0, TOP_POINTS_SIZE);
  if (!dsTop.length) {
    setHtmlIfChanged(topElement, stateBoxHtml('empty', 'Chưa có trận đôi nào kết thúc để tính điểm.'));
    return;
  }
  const dsSauBuc = dsTop.slice(PODIUM_SIZE);
  setHtmlIfChanged(topElement, `<div class="board-layout">
      <div class="board-podium">${podiumHtml(dsTop)}</div>
      ${dsSauBuc.length ? `<div class="board-rest">${leaderboardListHtml(dsSauBuc, { isCompact: true })}</div>` : ''}
    </div>
    <p class="rule-note">${esc(CLUB_POINTS_RULE)}</p>
    <p class="center"><a class="btn btn-soft" href="${esc(pageHref('bxh'))}">Xem bảng điểm đầy đủ ${iconHtml('arrow')}</a></p>`);
}

setupSiteNav('index');
setInterval(updateCountdown, COUNTDOWN_TICK_MS);
watchClubData(snapshot => {
  renderFeatured(snapshot);
  renderStats(snapshot);
  renderTournaments(snapshot);
  renderTopPoints(snapshot);
});
