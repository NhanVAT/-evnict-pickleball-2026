// Tab VĐV: danh sách /clb/players, sửa tên/phòng/giới tính tại chỗ, điểm CLB cộng dồn mọi giải,
// nút ghi VĐV giải EVNICT 2026 vào CLB (chỉ thêm người chưa có, không đè hồ sơ đã sửa).
import { esc, normalize } from './util.js';
import { chuanHoaTen } from './player-id.js';
import { xepHangClb } from './club-points.js';
import { GENDER_LABELS, buildLegacyImportUpdate } from './admin-model.js';
import { elementById } from './admin-view.js';

// Giới hạn theo luật /clb/players trong database.rules.json
const NAME_MAX_LENGTH = 60;
const UNIT_MAX_LENGTH = 40;

export function createPlayersTab(ctx) {
  const playersList = elementById('players-list');
  const searchInput = elementById('player-search');
  playersList.dataset.rerender = '';

  function renderImportBox() {
    const legacyPlayers = ctx.state.legacy?.players ?? {};
    const soVdvGiaiCu = Object.keys(legacyPlayers).length;
    const soVdvChuaVaoClb = Object.keys(legacyPlayers).filter(playerId => !ctx.state.club.players[playerId]).length;
    elementById('import-legacy').innerHTML = ctx.state.legacy
      ? `<p>Giải EVNICT 2026 có <b>${soVdvGiaiCu}</b> VĐV, <b>${soVdvChuaVaoClb}</b> người chưa có trong danh sách CLB.</p>
        <button type="button" class="primary" data-act="import-legacy"${soVdvChuaVaoClb ? '' : ' disabled'}>Ghi VĐV giải EVNICT 2026 vào CLB</button>`
      : '<p class="muted">Không tải được dữ liệu giải EVNICT 2026.</p>';
  }

  function genderSelectHtml(genderCode) {
    const genderOptions = [['', '—'], ...Object.entries(GENDER_LABELS)];
    return `<select data-field="gender" aria-label="Giới tính">${genderOptions.map(([optionCode, optionLabel]) => `<option value="${optionCode}"${optionCode === (genderCode ?? '') ? ' selected' : ''}>${optionLabel}</option>`).join('')}</select>`;
  }

  function render() {
    renderImportBox();
    const clubPlayers = ctx.state.club.players;
    // Tên lấy từ CLB trước, VĐV giải cũ chưa ghi vào CLB vẫn hiện (chỉ xem) để BTC thấy đủ điểm
    const playersForNames = { ...(ctx.state.legacy?.players ?? {}), ...clubPlayers };
    const dsXepHang = xepHangClb(ctx.clubPoints(), playersForNames, { shouldIncludeUnplayed: false });
    const dsPlayerIdCoDiem = new Set(dsXepHang.map(dong => dong.playerId));
    const dsChuaThiDau = xepHangClb({}, clubPlayers, { shouldIncludeUnplayed: true })
      .filter(dong => !dsPlayerIdCoDiem.has(dong.playerId)).map(dong => ({ ...dong, hang: null }));
    const tuKhoa = normalize(searchInput.value.trim());
    const dsDong = [...dsXepHang, ...dsChuaThiDau].filter(dong => !tuKhoa || normalize(dong.name).includes(tuKhoa) || dong.playerId.includes(tuKhoa));
    const soVdvClb = Object.keys(clubPlayers).length;
    if (!dsDong.length) {
      playersList.innerHTML = `<p class="empty">${soVdvClb ? 'Không có VĐV nào khớp từ khoá.' : 'CLB chưa có VĐV nào.'}</p>`;
      return;
    }
    playersList.innerHTML = `<p class="muted small">CLB có ${soVdvClb} VĐV. Điểm CLB: thắng +hiệu số, thua −hiệu số mỗi trận đôi đã xong (tính cả trận xử thua).</p>
      <div class="table-scroll"><table class="club-table players-table">
      <thead><tr><th>Hạng</th><th class="l">Họ tên</th><th class="l">Phòng / đơn vị</th><th>Giới</th><th>Điểm CLB</th><th>Trận</th><th>T–B</th></tr></thead>
      <tbody>${dsDong.map(dong => {
    const isInClub = Boolean(clubPlayers[dong.playerId]);
    const nameCell = isInClub
      ? `<input data-field="name" value="${esc(dong.name)}" maxlength="${NAME_MAX_LENGTH}" aria-label="Họ tên"><small class="muted">mã ${esc(dong.playerId)}</small>`
      : `<b>${esc(dong.name)}</b><small class="muted">giải EVNICT 2026, chưa ghi vào CLB</small>`;
    const unitCell = isInClub ? `<input data-field="unit" value="${esc(dong.unit)}" maxlength="${UNIT_MAX_LENGTH}" aria-label="Phòng / đơn vị">` : esc(dong.unit);
    return `<tr data-player-id="${esc(dong.playerId)}" class="${isInClub ? '' : 'is-legacy-only'}">
          <td>${dong.hang ?? '–'}</td><td class="l name-cell">${nameCell}</td><td class="l">${unitCell}</td>
          <td>${isInClub ? genderSelectHtml(dong.gender) : esc(GENDER_LABELS[dong.gender] ?? '—')}</td>
          <td><b>${dong.diem > 0 ? '+' : ''}${dong.diem}</b></td><td>${dong.soTran}</td><td>${dong.thang}–${dong.thua}</td></tr>`;
  }).join('')}</tbody></table></div>`;
  }

  function fieldValueToSave(fieldName, rawValue) {
    if (fieldName === 'gender') return GENDER_LABELS[rawValue] ? rawValue : '';
    const giaTri = chuanHoaTen(rawValue);
    if (fieldName === 'name' && (giaTri.length < 1 || giaTri.length > NAME_MAX_LENGTH)) throw new Error(`Họ tên cần 1–${NAME_MAX_LENGTH} ký tự`);
    if (fieldName === 'unit' && giaTri.length > UNIT_MAX_LENGTH) throw new Error(`Phòng / đơn vị tối đa ${UNIT_MAX_LENGTH} ký tự`);
    return giaTri;
  }

  playersList.addEventListener('change', changeEvent => {
    const field = changeEvent.target.closest('[data-field]');
    if (!field) return;
    const playerId = field.closest('[data-player-id]').dataset.playerId;
    const fieldName = field.dataset.field;
    ctx.runWrite(null, async () => {
      const giaTriMoi = fieldValueToSave(fieldName, field.value);
      await ctx.store.clubUpdate({ [`players/${playerId}/${fieldName}`]: giaTriMoi });
    }, 'Đã lưu thông tin VĐV').then(isSaved => { if (!isSaved) render(); });
  });

  elementById('import-legacy').addEventListener('click', clickEvent => {
    const importButton = clickEvent.target.closest('button[data-act="import-legacy"]');
    if (!importButton) return;
    const { updates, soVdvThem } = buildLegacyImportUpdate(ctx.state.legacy?.players, ctx.state.club.players, ctx.store.serverTimestamp());
    if (!soVdvThem) { ctx.showToast('Mọi VĐV giải EVNICT 2026 đã có trong CLB'); return; }
    ctx.runWrite(importButton, () => ctx.store.clubUpdate(updates), `Đã ghi ${soVdvThem} VĐV giải EVNICT 2026 vào CLB`);
  });

  searchInput.addEventListener('input', render);

  return { render };
}
