// Hồ sơ VĐV: điểm CLB, hạng, thắng–thua, biểu đồ điểm cộng dồn, lịch sử từng trận (mới nhất trước) qua mọi giải.
import { esc } from './util.js';
import { sortHistoryNewestFirst, formatSignedPoints } from './club-data.js';
import { buildChartPoints, cumulativePointSeries, formatIsoDateVi, winRatePercent } from './club-display.js';
import { setupSiteNav, watchClubData, getPageParam, pageHref, stateBoxHtml, setHtmlIfChanged } from './page-shell.js';
import { signedPointsHtml, avatarHtml, CLUB_POINTS_RULE } from './club-render.js';

const $ = selector => document.querySelector(selector);
const playerId = getPageParam('id');
const GENDER_LABELS = { M: 'Nam', F: 'Nữ' };
// Khung vẽ biểu đồ (đơn vị SVG); chiều cao thật do CSS đặt
const CHART_WIDTH = 1000;
const CHART_HEIGHT = 200;
const CHART_PADDING = 14;

const leaderboardLinkHtml = () => `<a class="btn btn-soft" href="${esc(pageHref('bxh'))}">Xem bảng điểm CLB</a>`;

// ---------- Ô số liệu
function statTileHtml(label, valueHtml, extraHtml = '') {
  return `<div class="p-stat"><span class="p-stat-label">${esc(label)}</span><span class="p-stat-value">${valueHtml}</span>${extraHtml}</div>`;
}

function statsHtml(tongHop, dongXepHang, soVdvCoDiem) {
  const soTranThang = tongHop?.thang ?? 0;
  const soTran = tongHop?.soTran ?? 0;
  const tyLeThang = winRatePercent(soTranThang, soTran);
  return `<div class="profile-stats">
    ${statTileHtml('Điểm CLB', signedPointsHtml(tongHop?.diem ?? 0))}
    ${statTileHtml('Hạng', dongXepHang ? `#${dongXepHang.hang}<small>/${soVdvCoDiem}</small>` : '—')}
    ${statTileHtml('Thắng – thua', `${soTranThang}–${tongHop?.thua ?? 0}<small> · ${tyLeThang}%</small>`,
    `<span class="winbar" aria-hidden="true"><i style="width:${tyLeThang}%"></i></span>`)}
    ${statTileHtml('Số trận', String(soTran))}
  </div>`;
}

// ---------- Biểu đồ điểm cộng dồn (SVG tự vẽ)
// SVG giãn theo khung (preserveAspectRatio="none") để vừa cả điện thoại lẫn máy tính; nét và chấm dùng
// vector-effect="non-scaling-stroke" nên không bị méo. Chấm là đoạn dài 0 với đầu tròn, luôn tròn khi giãn.
const pathOf = points => points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');

function chartDotHtml(point, index, dsLichSuCuTruoc) {
  const dotPath = `M${point.x.toFixed(1)} ${point.y.toFixed(1)}h0`;
  const entry = dsLichSuCuTruoc[index - 1];
  const dotClass = index === 0 ? 'is-start' : entry.isWin ? 'is-win' : 'is-loss';
  const tooltip = index === 0 ? 'Bắt đầu: 0 điểm'
    : `Trận ${index} (${entry.tournamentName}): ${formatSignedPoints(entry.delta)}, tổng ${formatSignedPoints(point.value)}`;
  return `<g><path class="chart-dot-ring" d="${dotPath}" vector-effect="non-scaling-stroke"/><path class="chart-dot ${dotClass}" d="${dotPath}" vector-effect="non-scaling-stroke"/><title>${esc(tooltip)}</title></g>`;
}

function pointsChartHtml(dsLichSuCuTruoc) {
  const dsDiemCongDon = cumulativePointSeries(dsLichSuCuTruoc);
  const { points, zeroY } = buildChartPoints(dsDiemCongDon, { width: CHART_WIDTH, height: CHART_HEIGHT, padding: CHART_PADDING });
  if (!points.length) return '';
  const diemHienTai = dsDiemCongDon.at(-1);
  const diemCaoNhat = Math.max(...dsDiemCongDon);
  const diemCuoi = points.at(-1);
  const linePath = pathOf(points);
  const areaPath = `${linePath} L${diemCuoi.x.toFixed(1)} ${zeroY.toFixed(1)} L${points[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;
  const soTran = dsLichSuCuTruoc.length;
  return `<section class="chart-card" aria-labelledby="chart-title">
    <header><div><h2 id="chart-title">Điểm CLB qua từng trận</h2><span>${soTran} trận · cao nhất ${esc(formatSignedPoints(diemCaoNhat))}</span></div>
      <span class="chart-now">Hiện tại ${signedPointsHtml(diemHienTai)}</span></header>
    <svg class="points-chart" viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}" preserveAspectRatio="none" role="img" aria-label="Điểm CLB cộng dồn qua ${soTran} trận, hiện tại ${esc(formatSignedPoints(diemHienTai))}">
      <defs>
        <linearGradient id="chart-fill-plus" x1="0" y1="0" x2="0" y2="1"><stop class="chart-stop-plus" offset="0" stop-opacity=".35"/><stop class="chart-stop-plus" offset="1" stop-opacity=".02"/></linearGradient>
        <linearGradient id="chart-fill-minus" x1="0" y1="1" x2="0" y2="0"><stop class="chart-stop-minus" offset="0" stop-opacity=".35"/><stop class="chart-stop-minus" offset="1" stop-opacity=".02"/></linearGradient>
        <clipPath id="chart-clip-plus"><rect x="0" y="0" width="${CHART_WIDTH}" height="${zeroY}"/></clipPath>
        <clipPath id="chart-clip-minus"><rect x="0" y="${zeroY}" width="${CHART_WIDTH}" height="${CHART_HEIGHT - zeroY}"/></clipPath>
      </defs>
      <path class="chart-area-plus" clip-path="url(#chart-clip-plus)" d="${areaPath}"/>
      <path class="chart-area-minus" clip-path="url(#chart-clip-minus)" d="${areaPath}"/>
      <line class="chart-zero" x1="0" x2="${CHART_WIDTH}" y1="${zeroY}" y2="${zeroY}" vector-effect="non-scaling-stroke"/>
      <path class="chart-line" d="${linePath}" vector-effect="non-scaling-stroke"/>
      ${points.map((point, index) => chartDotHtml(point, index, dsLichSuCuTruoc)).join('')}
    </svg>
    <div class="chart-axis"><span>Trận đầu tiên</span><span>Đường đứt: mốc 0 điểm</span><span>Gần nhất</span></div>
  </section>`;
}

// ---------- Lịch sử trận dạng dòng thời gian, nhóm theo giải
function personLinkHtml(personId, players) {
  const name = players[personId]?.name ?? personId;
  return `<a class="tl-person" href="${esc(pageHref('vdv', { id: personId }))}">${avatarHtml(personId, name, 'sm')}${esc(name)}</a>`;
}

function forfeitNoteHtml(entry) {
  if (!entry.isForfeit) return '';
  return `<span class="pill forfeit">${entry.isWin ? 'Đối thủ bị xử thua' : 'Bị xử thua'}</span>`;
}

function historyItemHtml(entry, players) {
  const opponentsHtml = entry.opponentIds.map(opponentId => personLinkHtml(opponentId, players)).join('<span class="tl-vs">&amp;</span>');
  return `<li class="tl-item ${entry.isWin ? 'win' : 'loss'}">
    <div class="tl-top"><span class="tl-result">${entry.isWin ? 'Thắng' : 'Thua'}</span>
      <span class="tl-score">${esc(entry.scoreFor)}–${esc(entry.scoreAgainst)}</span>${forfeitNoteHtml(entry)}${signedPointsHtml(entry.delta)}</div>
    <p class="tl-match">${esc(entry.eventName)} · ${esc(entry.matchLabel)}</p>
    <div class="tl-people">
      <span><span class="tl-role">Cùng</span>${entry.partnerId ? personLinkHtml(entry.partnerId, players) : '—'}</span>
      <span><span class="tl-role">Gặp</span>${opponentsHtml}</span>
    </div>
  </li>`;
}

function timelineHtml(lichSu, players) {
  const dsDongHtml = [];
  let maGiaiTruoc = null;
  for (const entry of lichSu) {
    if (entry.tournamentId !== maGiaiTruoc) {
      maGiaiTruoc = entry.tournamentId;
      dsDongHtml.push(`<li class="tl-group"><a href="${esc(pageHref('giai', { id: entry.tournamentId }))}">${esc(entry.tournamentName)}</a><small>${esc(formatIsoDateVi(entry.tournamentDate))}</small></li>`);
    }
    dsDongHtml.push(historyItemHtml(entry, players));
  }
  return `<ol class="timeline">${dsDongHtml.join('')}</ol>`;
}

// ---------- Vẽ trang
function renderProfile(snapshot) {
  const profileElement = $('#profile');
  if (!snapshot.isReady) {
    if (snapshot.isUnavailable) setHtmlIfChanged(profileElement, stateBoxHtml('error', 'Chưa tải được dữ liệu (mạng chậm hoặc bị chặn). Trang sẽ tự cập nhật khi kết nối được.'));
    return;
  }
  const { players, diemTheoVdv, bangXepHang } = snapshot.model;
  const player = players[playerId];
  const tongHop = diemTheoVdv[playerId];
  if (!playerId || (!player && !tongHop)) {
    setHtmlIfChanged(profileElement, stateBoxHtml('empty', 'Không tìm thấy VĐV này. Có thể đường link bị sai.', leaderboardLinkHtml()));
    return;
  }
  const name = player?.name ?? playerId;
  $('#player-name').textContent = name;
  setHtmlIfChanged($('#player-avatar'), avatarHtml(playerId, name, 'xl'));
  document.title = `${name} · CLB Pickleball EVNICT`;
  $('#hero-meta').innerHTML = [player?.unit, GENDER_LABELS[player?.gender]].filter(Boolean).map(text => `<span>${esc(text)}</span>`).join('');

  const dongXepHang = bangXepHang.find(dong => dong.playerId === playerId);
  const lichSu = sortHistoryNewestFirst(tongHop?.lichSu);
  setHtmlIfChanged(profileElement, `
    ${statsHtml(tongHop, dongXepHang, bangXepHang.length)}
    ${pointsChartHtml([...lichSu].reverse())}
    <p class="rule-note">${esc(CLUB_POINTS_RULE)}</p>
    <h2 class="sec history-title">Lịch sử trận</h2>
    ${lichSu.length ? timelineHtml(lichSu, players) : stateBoxHtml('empty', 'Chưa có trận đôi nào kết thúc được tính điểm.')}`);
}

setupSiteNav('vdv');
watchClubData(renderProfile);
