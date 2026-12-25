// Giải EVNICT 2026 (tháng 9–10) không nằm trong /clb: định nghĩa ở data/tournament.json, tỷ số ở /scores.
// Ánh xạ tên VĐV sang playerId bằng slug để điểm CLB cộng dồn được với các giải sau.
import { chuanHoaTen, taoSlugTuTen } from './player-id.js';

export const LEGACY_TOURNAMENT_ID = 'evnict-2026';
export const LEGACY_DATA_URL = 'data/tournament.json';
// order thấp hơn giải mới để giải lưu trữ nằm cuối danh sách (xem compareTournaments)
export const LEGACY_ORDER = 0;
// Giới tính suy từ nội dung thi đấu: Đôi Nam, Đôi Nữ, Đôi Nam - Nữ (nam đứng trước trong file Excel)
const GENDERS_BY_EVENT = { MD: ['M', 'M'], WD: ['F', 'F'], XD: ['M', 'F'] };

// Thuần: không fetch, không đụng DOM. Trả bản sao `t` có teamPlayers, kèm danh sách VĐV theo slug.
// Cùng một tên ở nhiều nội dung là một người (giải cũ không có hai VĐV trùng họ tên).
export function mapLegacyTournament(t) {
  const players = {};
  const teamPlayers = {};
  for (const ev of t.events) {
    teamPlayers[ev.id] = {};
    for (const [code, names] of Object.entries(ev.teams)) {
      teamPlayers[ev.id][code] = names.map((name, index) => {
        const playerId = taoSlugTuTen(name);
        players[playerId] ??= { name: chuanHoaTen(name), unit: '', gender: GENDERS_BY_EVENT[ev.id]?.[index] ?? '' };
        return playerId;
      });
    }
  }
  return {
    id: LEGACY_TOURNAMENT_ID,
    meta: {
      name: t.title, date: t.date, dateText: t.dateText, venue: t.venue, hours: t.hours,
      status: 'done', capacity: null, format: 'legacy', order: LEGACY_ORDER,
    },
    t: { ...t, teamPlayers },
    players,
  };
}

// fetchJson cho phép test thay nguồn dữ liệu; mặc định đọc file tĩnh của trang
export async function loadLegacyTournament(fetchJson = url => fetch(url, { cache: 'no-cache' }).then(phanHoi => phanHoi.json())) {
  return mapLegacyTournament(await fetchJson(LEGACY_DATA_URL));
}
