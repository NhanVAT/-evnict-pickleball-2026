// Bảng điểm CLB: tính từ mọi giải (giải cũ + /clb), bục top 3, tìm tên không dấu.
import { esc, load, save } from './util.js';
import { filterLeaderboard } from './club-data.js';
import { setupSiteNav, watchClubData, stateBoxHtml, setHtmlIfChanged } from './page-shell.js';
import { leaderboardListHtml, podiumHtml, iconHtml, CLUB_POINTS_RULE } from './club-render.js';

const $ = selector => document.querySelector(selector);
const SEARCH_STORAGE_KEY = 'pb-bxh-q';
const PODIUM_SIZE = 3;
let latestSnapshot = null;

// Đang lọc thì chỉ hiện danh sách khớp; không lọc thì ba hạng đầu lên bục, danh sách từ hạng 4
function boardHtml(bangXepHang, dsDong) {
  const isFiltering = dsDong.length !== bangXepHang.length;
  if (!dsDong.length) return stateBoxHtml('empty', 'Không có VĐV nào khớp tên đang tìm.');
  if (isFiltering) return leaderboardListHtml(dsDong);
  const dsSauBuc = dsDong.slice(PODIUM_SIZE);
  return `<div class="board-podium on-bxh">${podiumHtml(dsDong)}</div>${dsSauBuc.length ? leaderboardListHtml(dsSauBuc) : ''}`;
}

function renderLeaderboard() {
  const boardElement = $('#leaderboard');
  if (!latestSnapshot?.isReady) {
    setHtmlIfChanged(boardElement, latestSnapshot?.isUnavailable
      ? stateBoxHtml('error', 'Chưa tải được dữ liệu điểm (mạng chậm hoặc bị chặn). Trang sẽ tự cập nhật khi kết nối được.')
      : stateBoxHtml('loading', 'Đang tính điểm CLB…'));
    return;
  }
  const { bangXepHang, tournaments } = latestSnapshot.model;
  if (!bangXepHang.length) {
    setHtmlIfChanged(boardElement, stateBoxHtml('empty', 'Chưa có trận đôi nào kết thúc để tính điểm.'));
    return;
  }
  const dsDong = filterLeaderboard(bangXepHang, $('#search').value);
  const soGiaiCoDiem = tournaments.filter(giai => giai.t).length;
  $('#hero-meta').innerHTML = `<span>${bangXepHang.length} VĐV có điểm</span><span>Tính từ ${soGiaiCoDiem} giải</span>`;
  setHtmlIfChanged(boardElement, `<p class="board-meta">${bangXepHang.length} VĐV, tính từ ${soGiaiCoDiem} giải${dsDong.length !== bangXepHang.length ? ` · đang lọc <b>${dsDong.length}</b> người` : ''}</p>
    ${boardHtml(bangXepHang, dsDong)}`);
}

setupSiteNav('bxh');
$('#points-rule').innerHTML = `${iconHtml('chart')}<span><b>Cách tính:</b> ${esc(CLUB_POINTS_RULE)} Mọi VĐV bắt đầu từ 0.</span>`;
const searchInput = $('#search');
searchInput.value = load(SEARCH_STORAGE_KEY, '');
searchInput.addEventListener('input', () => { save(SEARCH_STORAGE_KEY, searchInput.value); renderLeaderboard(); });
watchClubData(snapshot => { latestSnapshot = snapshot; renderLeaderboard(); });
