// Dữ liệu giả cho giải ttpm16: 32 VĐV tên "VĐV A01"…, mã "vdv-a01"…, mỗi người một ô bốc thăm đúng cơ cấu.
import { TTPM16_LEVEL_QUOTA } from '../../public/js/tournament-builder.js';

export const FAKE_META = {
  name: 'Giải thử nghiệm', date: '2026-12-29', dateText: 'Thứ Ba, 29/12/2026',
  venue: 'Sân thử', hours: '16h00 – 19h00', status: 'live', capacity: 32, format: 'ttpm16', order: 1,
};

export const fakePlayerId = (level, slot) => `vdv-${level.toLowerCase()}${String(slot).padStart(2, '0')}`;
export const fakePlayerName = (level, slot) => `VĐV ${level}${String(slot).padStart(2, '0')}`;

export function buildFakeRoster() {
  const entries = {};
  const players = {};
  for (const [level, quota] of Object.entries(TTPM16_LEVEL_QUOTA)) {
    for (let slot = 1; slot <= quota; slot++) {
      const playerId = fakePlayerId(level, slot);
      entries[playerId] = { level, slot };
      players[playerId] = { name: fakePlayerName(level, slot), unit: 'Phòng thử', gender: 'M' };
    }
  }
  return { entries, players };
}

export const done = (s1, s2) => ({ s1, s2, status: 'done' });
