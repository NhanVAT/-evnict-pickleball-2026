// Bảng điểm CLB: tính từ mọi giải (giải cũ + /clb), tìm tên không dấu.
import { esc, load, save } from './util.js';
import { filterLeaderboard } from './club-data.js';
import { setupSiteNav, watchClubData, stateBoxHtml } from './page-shell.js';
import { leaderboardTableHtml, CLUB_POINTS_RULE } from './club-render.js';

const $ = selector => document.querySelector(selector);
const SEARCH_STORAGE_KEY = 'pb-bxh-q';
let latestSnapshot = null;

function renderLeaderboard() {
  const boardElement = $('#leaderboard');
  if (!latestSnapshot?.isReady) {
    boardElement.innerHTML = latestSnapshot?.isUnavailable
      ? stateBoxHtml('error', 'Chưa tải được dữ liệu điểm (mạng chậm hoặc bị chặn). Trang sẽ tự cập nhật khi kết nối được.')
      : stateBoxHtml('loading', 'Đang tính điểm CLB…');
    return;
  }
  const { bangXepHang, tournaments } = latestSnapshot.model;
  if (!bangXepHang.length) {
    boardElement.innerHTML = stateBoxHtml('empty', 'Chưa có trận đôi nào kết thúc để tính điểm.');
    return;
  }
  const dsDong = filterLeaderboard(bangXepHang, $('#search').value);
  const soGiaiCoDiem = tournaments.filter(giai => giai.t).length;
  boardElement.innerHTML = `<p class="muted small">${bangXepHang.length} VĐV, tính từ ${soGiaiCoDiem} giải${dsDong.length !== bangXepHang.length ? ` · đang lọc ${dsDong.length} người` : ''}</p>
    ${dsDong.length ? leaderboardTableHtml(dsDong) : stateBoxHtml('empty', 'Không có VĐV nào khớp tên đang tìm.')}`;
}

setupSiteNav('bxh');
$('#points-rule').innerHTML = `<b>Cách tính:</b> ${esc(CLUB_POINTS_RULE)}`;
const searchInput = $('#search');
searchInput.value = load(SEARCH_STORAGE_KEY, '');
searchInput.addEventListener('input', () => { save(SEARCH_STORAGE_KEY, searchInput.value); renderLeaderboard(); });
watchClubData(snapshot => { latestSnapshot = snapshot; renderLeaderboard(); });
