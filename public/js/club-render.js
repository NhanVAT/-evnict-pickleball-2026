// Mảnh HTML dùng chung giữa trang CLB, bảng điểm và hồ sơ VĐV. Mọi chuỗi từ DB đều qua esc().
import { esc } from './util.js';
import { formatSignedPoints, STATUS_LABELS } from './club-data.js';
import { pageHref } from './page-shell.js';

export const pointsClassOf = diem => (diem > 0 ? 'pts-plus' : diem < 0 ? 'pts-minus' : 'pts-zero');

export const signedPointsHtml = diem => `<b class="club-pts ${pointsClassOf(diem)}">${esc(formatSignedPoints(diem))}</b>`;

export const statusBadgeHtml = status => `<span class="t-badge st-${esc(status)}">${esc(STATUS_LABELS[status] ?? status)}</span>`;

export const playerLinkHtml = (playerId, name) => `<a href="${esc(pageHref('vdv', { id: playerId }))}">${esc(name || playerId)}</a>`;

// Ba hạng đầu (kể cả đồng hạng) được tô màu
const PODIUM_RANK = 3;

export const CLUB_POINTS_RULE = 'Mỗi trận đôi, mỗi người đội thắng cộng hiệu số, đội thua trừ hiệu số, tính cả trận xử thua.';

// isCompact: bản rút gọn ở trang chủ (top 10), không có cột phòng và thắng–thua
export function leaderboardTableHtml(dsDong, { isCompact = false } = {}) {
  const head = isCompact
    ? '<tr><th>Hạng</th><th class="l">VĐV</th><th>Điểm</th><th title="Số trận">Trận</th></tr>'
    : '<tr><th>Hạng</th><th class="l">VĐV</th><th class="l col-unit">Phòng</th><th>Điểm</th><th title="Số trận">Trận</th><th title="Thắng – thua">T–B</th></tr>';
  const rows = dsDong.map(dong => `<tr>
      <td class="rank-cell${dong.hang <= PODIUM_RANK ? ' top-rank' : ''}">${dong.hang}</td>
      <td class="l">${playerLinkHtml(dong.playerId, dong.name)}${!isCompact && dong.unit ? `<span class="unit-inline">${esc(dong.unit)}</span>` : ''}</td>
      ${isCompact ? '' : `<td class="l col-unit muted">${esc(dong.unit)}</td>`}
      <td>${signedPointsHtml(dong.diem)}</td><td>${dong.soTran}</td>
      ${isCompact ? '' : `<td class="nowrap">${dong.thang}–${dong.thua}</td>`}
    </tr>`).join('');
  return `<div class="table-card lb-card"><table class="lb-table"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
}
