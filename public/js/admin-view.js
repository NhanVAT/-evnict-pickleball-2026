// Mảnh giao diện dùng chung của các tab trang BTC. Mọi chuỗi lấy từ DB đều qua esc() trước khi vào innerHTML,
// vì đăng ký là dữ liệu công khai ai cũng gửi được.
import { esc } from './util.js';
import { TTPM16_LEVELS } from './tournament-builder.js';
import { countEntriesByLevel, GENDER_LABELS } from './admin-model.js';

export const elementById = elementId => document.getElementById(elementId);

export function levelOptionsHtml(selectedLevel, placeholderText = '') {
  const placeholderOption = placeholderText ? `<option value=""${selectedLevel ? '' : ' selected'}>${esc(placeholderText)}</option>` : '';
  return placeholderOption + TTPM16_LEVELS.map(level => `<option value="${level}"${level === selectedLevel ? ' selected' : ''}>${level}</option>`).join('');
}

export const genderLabelOf = genderCode => GENDER_LABELS[genderCode] ?? '—';

export function formatRegistrationTime(createdAtMs) {
  if (!Number.isFinite(createdAtMs)) return '';
  const thoiDiem = new Date(createdAtMs);
  const twoDigits = soNguyen => String(soNguyen).padStart(2, '0');
  return `${twoDigits(thoiDiem.getHours())}:${twoDigits(thoiDiem.getMinutes())} ${twoDigits(thoiDiem.getDate())}/${twoDigits(thoiDiem.getMonth() + 1)}`;
}

// Ô đếm theo nhóm trình: xanh là đủ, đỏ là thiếu, vàng là dư so với số ô (A3, D3; B, C theo số người, thiếu B thì có cặp C–C)
export function levelCountersHtml(entries, extraHtml = '') {
  const demTheoTrinh = countEntriesByLevel(entries);
  const tongVdv = Object.values(demTheoTrinh).reduce((tong, dem) => tong + dem.soVdv, 0);
  const tongQuota = Object.values(demTheoTrinh).reduce((tong, dem) => tong + dem.quota, 0);
  const cells = TTPM16_LEVELS.map(level => {
    const { soVdv, quota, chenhLech } = demTheoTrinh[level];
    const trangThai = chenhLech < 0 ? 'is-short' : chenhLech > 0 ? 'is-over' : 'is-ok';
    const ghiChu = chenhLech < 0 ? `thiếu ${-chenhLech}` : chenhLech > 0 ? `dư ${chenhLech}` : 'đủ';
    return `<span class="level-count ${trangThai}"><b>${level}</b> ${soVdv}/${quota} <small>${ghiChu}</small></span>`;
  }).join('');
  return `${cells}<span class="level-total">Đã nhận <b>${tongVdv}</b>/${tongQuota}</span>${extraHtml}`;
}
