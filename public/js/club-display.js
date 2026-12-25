// Phép tính thuần cho phần trình bày của các trang CLB: chữ viết tắt và màu avatar, giờ bắt đầu giải và đếm ngược,
// tỷ lệ thắng, đường điểm cộng dồn cho biểu đồ, số liệu tổng của CLB, giải nổi bật ở trang chủ.
// Không fetch, không đụng DOM, nên test được bằng node --test.
import { TOURNAMENT_STATUS } from './club-data.js';

// Số màu avatar khai báo trong club.css (.avatar.av-0 … .av-7)
export const AVATAR_PALETTE_SIZE = 8;

// Asia/Ho_Chi_Minh cố định UTC+7, không đổi giờ mùa hè, nên cộng trừ thẳng được
const VIETNAM_UTC_OFFSET_HOURS = 7;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

// Giải đang đấu nổi bật hơn giải đang mở đăng ký, rồi tới giải đã đóng đăng ký
const FEATURED_STATUS_PRIORITY = Object.freeze({
  [TOURNAMENT_STATUS.LIVE]: 0,
  [TOURNAMENT_STATUS.REGISTRATION]: 1,
  [TOURNAMENT_STATUS.CLOSED]: 2,
});

const firstLetterOf = word => Array.from(word)[0].toLocaleUpperCase('vi');

// "Nguyễn Văn An" → "NA": chữ đầu của họ và của tên gọi, đủ phân biệt trên avatar nhỏ
export function initialsOf(name) {
  const dsTu = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!dsTu.length) return '?';
  if (dsTu.length === 1) return firstLetterOf(dsTu[0]);
  return firstLetterOf(dsTu[0]) + firstLetterOf(dsTu.at(-1));
}

// Băm FNV-1a mã VĐV ra một màu cố định: cùng một người luôn cùng màu ở mọi trang, mọi lần mở
export function avatarColorIndexOf(playerId, paletteSize = AVATAR_PALETTE_SIZE) {
  let hash = 0x811c9dc5;
  for (const character of String(playerId ?? '')) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % paletteSize;
}

// "16h00 – 19h00", "16h – 19h", "16:30" → { gio, phut } của giờ bắt đầu; không đọc được thì null
export function parseStartTime(hoursText) {
  const match = String(hoursText ?? '').match(/(\d{1,2})\s*(?:h|g|:|giờ)\s*(\d{2})?/i);
  if (!match) return null;
  const gio = Number(match[1]);
  const phut = Number(match[2] ?? 0);
  if (gio > 23 || phut > 59) return null;
  return { gio, phut };
}

// Mốc bắt đầu giải (ms UTC) từ meta.date 'YYYY-MM-DD' và meta.hours, theo giờ Việt Nam.
// Thiếu giờ thì lấy 0h00 ngày thi đấu; ngày sai định dạng thì null.
export function tournamentStartMs(meta) {
  const dateMatch = String(meta?.date ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return null;
  const [, nam, thang, ngay] = dateMatch.map(Number);
  const startTime = parseStartTime(meta?.hours) ?? { gio: 0, phut: 0 };
  return Date.UTC(nam, thang - 1, ngay, startTime.gio - VIETNAM_UTC_OFFSET_HOURS, startTime.phut);
}

// Ô lịch trên thẻ giải: '2027-01-12' → { ngay: '12', thang: 'Th 1', nam: '2027' }; sai định dạng thì null
export function dateBadgeParts(dateIso) {
  const dateMatch = String(dateIso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return null;
  return { ngay: dateMatch[3], thang: `Th ${Number(dateMatch[2])}`, nam: dateMatch[1] };
}

// '2027-01-12' → '12/01/2027'; không đúng định dạng thì trả nguyên chuỗi (rỗng nếu thiếu)
export function formatIsoDateVi(dateIso) {
  const dateMatch = String(dateIso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return dateMatch ? `${dateMatch[3]}/${dateMatch[2]}/${dateMatch[1]}` : String(dateIso ?? '');
}

// Phần còn lại tới mốc: { isPast, ngay, gio, phut, giay }; đã qua mốc thì mọi phần bằng 0
export function countdownParts(targetMs, nowMs) {
  const conLaiMs = Math.max(0, targetMs - nowMs);
  return {
    isPast: targetMs <= nowMs,
    ngay: Math.floor(conLaiMs / MS_PER_DAY),
    gio: Math.floor((conLaiMs % MS_PER_DAY) / MS_PER_HOUR),
    phut: Math.floor((conLaiMs % MS_PER_HOUR) / MS_PER_MINUTE),
    giay: Math.floor((conLaiMs % MS_PER_MINUTE) / MS_PER_SECOND),
  };
}

// Phần trăm thắng làm tròn; chưa đấu trận nào thì 0
export function winRatePercent(soTranThang, soTran) {
  if (!soTran) return 0;
  return Math.round((soTranThang / soTran) * 100);
}

// dsLichSuCuTruoc: lịch sử trận cũ nhất trước → [0, sau trận 1, sau trận 2, …] để vẽ biểu đồ bắt đầu từ 0
export function cumulativePointSeries(dsLichSuCuTruoc) {
  const dsDiem = [0];
  for (const entry of dsLichSuCuTruoc ?? []) dsDiem.push(dsDiem.at(-1) + (Number(entry?.delta) || 0));
  return dsDiem;
}

// Toạ độ SVG cho biểu đồ đường: trục y luôn chứa 0 để thấy rõ lúc điểm âm, dương.
// → { points: [{ x, y, value }], zeroY }; ít hơn 2 giá trị thì points rỗng.
export function buildChartPoints(dsGiaTri, { width, height, padding = 0 }) {
  if (!dsGiaTri || dsGiaTri.length < 2) return { points: [], zeroY: height / 2 };
  const giaTriNhoNhat = Math.min(0, ...dsGiaTri);
  const giaTriLonNhat = Math.max(0, ...dsGiaTri);
  const bienDo = giaTriLonNhat - giaTriNhoNhat;
  const chieuRongVe = width - padding * 2;
  const chieuCaoVe = height - padding * 2;
  // Mọi giá trị bằng nhau (toàn 0) thì kẻ đường ngang giữa khung
  const toY = value => padding + (bienDo ? ((giaTriLonNhat - value) / bienDo) * chieuCaoVe : chieuCaoVe / 2);
  const points = dsGiaTri.map((value, index) => ({
    x: padding + (index / (dsGiaTri.length - 1)) * chieuRongVe,
    y: toY(value),
    value,
  }));
  return { points, zeroY: toY(0) };
}

// Số liệu dải thống kê ở trang chủ, tính từ mô hình của buildClubModel
export function summarizeClub(model) {
  const dsMaTran = new Set();
  let tongDiemDaTrao = 0;
  for (const tongHop of Object.values(model?.diemTheoVdv ?? {})) {
    for (const entry of tongHop.lichSu ?? []) {
      dsMaTran.add(`${entry.tournamentId}/${entry.matchId}`);
      if (entry.delta > 0) tongDiemDaTrao += entry.delta;
    }
  }
  return {
    soVdv: Object.keys(model?.players ?? {}).length,
    soGiai: (model?.tournaments ?? []).length,
    soTranDaDau: dsMaTran.size,
    tongDiemDaTrao,
  };
}

// Giải đưa lên khối nổi bật: giải CLB đang đấu, rồi đang mở đăng ký, rồi đã đóng đăng ký;
// cùng trạng thái thì giải bắt đầu sớm hơn trước. Không có giải nào như vậy thì null.
export function pickFeaturedTournament(dsGiai) {
  const dsUngVien = (dsGiai ?? []).filter(giai => !giai.isLegacy && giai.meta?.status in FEATURED_STATUS_PRIORITY);
  if (!dsUngVien.length) return null;
  const startOf = giai => tournamentStartMs(giai.meta) ?? Number.MAX_SAFE_INTEGER;
  return [...dsUngVien].sort((a, b) => FEATURED_STATUS_PRIORITY[a.meta.status] - FEATURED_STATUS_PRIORITY[b.meta.status]
    || startOf(a) - startOf(b))[0];
}
