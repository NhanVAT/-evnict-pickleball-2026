// Mảnh HTML dùng chung giữa trang CLB, bảng điểm và hồ sơ VĐV. Mọi chuỗi từ DB đều qua esc().
import { esc } from './util.js';
import { formatSignedPoints, STATUS_LABELS } from './club-data.js';
import { initialsOf, avatarColorIndexOf, winRatePercent } from './club-display.js';
import { pageHref } from './page-shell.js';

export const pointsClassOf = diem => (diem > 0 ? 'pts-plus' : diem < 0 ? 'pts-minus' : 'pts-zero');

export const signedPointsHtml = diem => `<b class="club-pts ${pointsClassOf(diem)}">${esc(formatSignedPoints(diem))}</b>`;

export const statusBadgeHtml = status => `<span class="t-badge st-${esc(status)}">${esc(STATUS_LABELS[status] ?? status)}</span>`;

export const playerLinkHtml = (playerId, name) => `<a href="${esc(pageHref('vdv', { id: playerId }))}">${esc(name || playerId)}</a>`;

// Biểu tượng nét mảnh tự vẽ (24×24, theo currentColor), không dùng thư viện ngoài
const ICON_PATHS = Object.freeze({
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2A6.5 6.5 0 0 1 21.5 20"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4.5A3.5 3.5 0 0 0 8.4 10M16 6h3.5a3.5 3.5 0 0 1-3.9 4M12 13v4M8 21h8M9.5 17h5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  paddle: '<path d="M14.5 3.5a5 5 0 0 1 6 6l-4.8 4.8a3 3 0 0 1-3.2.7L9 18.5l-3.5-3.5 3.5-3.5a3 3 0 0 1 .7-3.2z"/><path d="M5.5 15l-2.5 2.5 3.5 3.5L9 18.5"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M7 15l4-4 3 3 5-6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
});

export function iconHtml(iconName, extraClass = '') {
  return `<svg class="icon${extraClass ? ` ${extraClass}` : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[iconName] ?? ''}</svg>`;
}

// Ngày, giờ, địa điểm của giải, mỗi dòng một biểu tượng; dòng thiếu dữ liệu thì bỏ
export function tournamentMetaListHtml(meta, className) {
  const dsMuc = [['calendar', meta?.dateText], ['clock', meta?.hours], ['pin', meta?.venue]].filter(([, text]) => text);
  return `<ul class="${esc(className)}">${dsMuc.map(([iconName, text]) => `<li>${iconHtml(iconName)}<span>${esc(text)}</span></li>`).join('')}</ul>`;
}

// Thanh tiến độ đăng ký; giải không giới hạn chỗ thì chỉ hiện số người
export function registrationProgressHtml(soDangKy, capacity) {
  if (!capacity) return `<p class="t-reg-text">${iconHtml('users')}<span><b>${soDangKy}</b> người đã đăng ký</span></p>`;
  const phanTram = Math.min(100, (soDangKy / capacity) * 100);
  const soChoConLai = Math.max(0, capacity - soDangKy);
  const isFull = soChoConLai === 0;
  return `<div class="reg-progress${isFull ? ' is-full' : ''}">
    <div class="reg-progress-label"><span><b>${soDangKy}</b>/${capacity} đã đăng ký</span>
      <span class="reg-progress-left">${isFull ? 'Đã đủ chỗ' : `Còn ${soChoConLai} chỗ`}</span></div>
    <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${capacity}" aria-valuenow="${soDangKy}" aria-label="Số người đã đăng ký"><i style="width:${phanTram}%"></i></div>
  </div>`;
}

// Ba hạng đầu đứng trên bục; trang chủ hiện tới hạng 10
const PODIUM_SIZE = 3;
const PODIUM_PLACE_LABELS = ['Hạng nhất', 'Hạng nhì', 'Hạng ba'];

export const CLUB_POINTS_RULE = 'Mỗi trận đôi, mỗi người đội thắng cộng hiệu số, đội thua trừ hiệu số, tính cả trận xử thua.';

// size: sm | md | lg | xl — màu cố định theo mã VĐV nên mỗi người nhận ra nhau qua mọi trang
export function avatarHtml(playerId, name, size = 'md') {
  return `<span class="avatar av-${avatarColorIndexOf(playerId)} avatar-${esc(size)}" aria-hidden="true">${esc(initialsOf(name || playerId))}</span>`;
}

function podiumStepHtml(dong, index) {
  return `<li class="podium-step place-${index + 1}">
    <a class="podium-link" href="${esc(pageHref('vdv', { id: dong.playerId }))}">
      <span class="podium-avatar">${avatarHtml(dong.playerId, dong.name, index === 0 ? 'xl' : 'lg')}<span class="medal" aria-hidden="true">${dong.hang}</span></span>
      <span class="sr-only">${esc(PODIUM_PLACE_LABELS[index])}:</span>
      <b class="podium-name">${esc(dong.name)}</b>
      <span class="podium-unit">${esc(dong.unit || ' ')}</span>
      ${signedPointsHtml(dong.diem)}
      <span class="podium-record">${dong.thang}T – ${dong.thua}B</span>
    </a>
    <span class="podium-block" aria-hidden="true"><span>${dong.hang}</span></span>
  </li>`;
}

// Bục vinh quang cho ba dòng đầu (thứ tự DOM 1-2-3, CSS xếp 2-1-3)
export function podiumHtml(dsDong) {
  const dsTop = dsDong.slice(0, PODIUM_SIZE);
  if (!dsTop.length) return '';
  return `<ol class="podium-board podium-count-${dsTop.length}" aria-label="Ba hạng đầu">${dsTop.map(podiumStepHtml).join('')}</ol>`;
}

function leaderboardRowHtml(dong, isCompact) {
  const tyLeThang = winRatePercent(dong.thang, dong.soTran);
  const formHtml = isCompact ? '' : `<span class="lb-form" title="Tỷ lệ thắng ${tyLeThang}%">
      <span class="lb-wl"><b>${dong.thang}</b>T – <b>${dong.thua}</b>B<span class="lb-rate">${tyLeThang}%</span></span>
      <span class="winbar" aria-hidden="true"><i style="width:${tyLeThang}%"></i></span></span>`;
  return `<li class="lb-row${dong.hang <= PODIUM_SIZE ? ` is-top rank-${dong.hang}` : ''}">
    <a class="lb-link" href="${esc(pageHref('vdv', { id: dong.playerId }))}">
      <span class="lb-rank"><span class="sr-only">Hạng </span>${dong.hang}</span>
      ${avatarHtml(dong.playerId, dong.name, 'md')}
      <span class="lb-who"><b class="lb-name">${esc(dong.name)}</b><span class="lb-unit">${esc(dong.unit)}${isCompact ? '' : `<span class="lb-matches-inline"> · ${dong.soTran} trận</span>`}</span></span>
      ${formHtml}
      <span class="lb-matches">${dong.soTran}<small> trận</small></span>
      <span class="lb-points">${signedPointsHtml(dong.diem)}</span>
    </a>
  </li>`;
}

// isCompact: bản rút gọn ở trang chủ, không có cột thắng–thua
export function leaderboardListHtml(dsDong, { isCompact = false } = {}) {
  const head = `<div class="lb-head" aria-hidden="true"><span>Hạng</span><span>VĐV</span>${isCompact ? '' : '<span class="lb-head-form">Thắng – thua</span>'}<span class="lb-head-matches">Trận</span><span>Điểm</span></div>`;
  return `<div class="lb-card${isCompact ? ' is-compact' : ''}">${head}<ol class="lb-list">${dsDong.map(dong => leaderboardRowHtml(dong, isCompact)).join('')}</ol></div>`;
}
