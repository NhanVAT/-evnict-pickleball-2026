// Hồ sơ VĐV: điểm CLB, thắng–thua, lịch sử từng trận (mới nhất trước) qua mọi giải.
import { esc } from './util.js';
import { sortHistoryNewestFirst } from './club-data.js';
import { setupSiteNav, watchClubData, getPageParam, pageHref, stateBoxHtml } from './page-shell.js';
import { signedPointsHtml, playerLinkHtml, CLUB_POINTS_RULE } from './club-render.js';

const $ = selector => document.querySelector(selector);
const playerId = getPageParam('id');
const GENDER_LABELS = { M: 'Nam', F: 'Nữ' };

const leaderboardLinkHtml = () => `<a class="btn" href="${esc(pageHref('bxh'))}">Xem bảng điểm CLB</a>`;

function forfeitNoteHtml(entry) {
  if (!entry.isForfeit) return '';
  return `<span class="pill forfeit">${entry.isWin ? 'Đối thủ bị xử thua' : 'Bị xử thua'}</span>`;
}

function historyItemHtml(entry, players) {
  const nameOfPlayer = id => playerLinkHtml(id, players[id]?.name);
  const ketQua = entry.isWin ? 'Thắng' : 'Thua';
  return `<li class="h-item ${entry.isWin ? 'win' : 'loss'}">
    <div class="h-top"><a class="h-tournament" href="${esc(pageHref('giai', { id: entry.tournamentId }))}">${esc(entry.tournamentName)}</a>
      <span class="sp"></span>${signedPointsHtml(entry.delta)}</div>
    <p class="h-match muted small">${esc(entry.eventName)} · ${esc(entry.matchLabel)}</p>
    <p class="h-score"><b>${ketQua} ${esc(entry.scoreFor)}–${esc(entry.scoreAgainst)}</b> ${forfeitNoteHtml(entry)}</p>
    <p class="h-people small"><span>Cùng: ${entry.partnerId ? nameOfPlayer(entry.partnerId) : '—'}</span>
      <span>Gặp: ${entry.opponentIds.map(nameOfPlayer).join(' – ')}</span></p>
  </li>`;
}

function statTileHtml(label, valueHtml) {
  return `<div class="stat-tile"><span class="stat-label">${esc(label)}</span><span class="stat-value">${valueHtml}</span></div>`;
}

function renderProfile(snapshot) {
  const profileElement = $('#profile');
  if (!snapshot.isReady) {
    if (snapshot.isUnavailable) profileElement.innerHTML = stateBoxHtml('error', 'Chưa tải được dữ liệu (mạng chậm hoặc bị chặn). Trang sẽ tự cập nhật khi kết nối được.');
    return;
  }
  const { players, diemTheoVdv, bangXepHang } = snapshot.model;
  const player = players[playerId];
  const tongHop = diemTheoVdv[playerId];
  if (!playerId || (!player && !tongHop)) {
    profileElement.innerHTML = stateBoxHtml('empty', 'Không tìm thấy VĐV này. Có thể đường link bị sai.', leaderboardLinkHtml());
    return;
  }
  const name = player?.name ?? playerId;
  $('#player-name').textContent = name;
  document.title = `${name} · CLB Pickleball EVNICT`;
  $('#hero-meta').innerHTML = [player?.unit, GENDER_LABELS[player?.gender]].filter(Boolean).map(text => `<span>${esc(text)}</span>`).join('');

  const dongXepHang = bangXepHang.find(dong => dong.playerId === playerId);
  const lichSu = sortHistoryNewestFirst(tongHop?.lichSu);
  profileElement.innerHTML = `
    <div class="stat-grid">
      ${statTileHtml('Điểm CLB', signedPointsHtml(tongHop?.diem ?? 0))}
      ${statTileHtml('Hạng', dongXepHang ? `${dongXepHang.hang}<small>/${bangXepHang.length}</small>` : '—')}
      ${statTileHtml('Thắng – thua', `${tongHop?.thang ?? 0}–${tongHop?.thua ?? 0}`)}
      ${statTileHtml('Số trận', String(tongHop?.soTran ?? 0))}
    </div>
    <p class="muted small">${esc(CLUB_POINTS_RULE)}</p>
    <h2 class="sec">Lịch sử trận</h2>
    ${lichSu.length ? `<ol class="history">${lichSu.map(entry => historyItemHtml(entry, players)).join('')}</ol>`
    : stateBoxHtml('empty', 'Chưa có trận đôi nào kết thúc được tính điểm.')}`;
}

setupSiteNav('vdv');
watchClubData(renderProfile);
