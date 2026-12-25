// Dữ liệu mẫu cho chế độ thử `?demo&seed=ttpm`. Tên mẫu dạng "VĐV A01", không dùng tên người thật.
import { TTPM16_FORMAT_ID } from './tournament-builder.js';

export const DEMO_TTPM_TOURNAMENT_ID = 'ttpm-2026';

export const DEMO_TTPM_META = Object.freeze({
  name: 'Giải Pickleball TTPM - EVNICT 2026',
  date: '2026-12-29',
  dateText: 'Thứ Ba, 29/12/2026',
  venue: 'Sân Pickleball Đông Đô (sân 7, 8, 9, 10)',
  hours: '16h00 – 19h00',
  status: 'registration',
  capacity: 32,
  format: TTPM16_FORMAT_ID,
  // Lớn hơn order của giải lưu trữ EVNICT 2026 (0) để hiện đầu danh sách
  order: 1,
});

// 34 người: dư 2 so với 32 chỗ để thử thao tác loại; trình tự đánh giá lệch đôi chút so với nhóm tên
const SEED_LEVEL_COUNTS = [['A', 4], ['B', 14], ['C', 13], ['D', 3]];

export function buildDemoTtpmRegistrations(startTimeMs) {
  const registrations = {};
  let sequence = 0;
  for (const [level, soNguoi] of SEED_LEVEL_COUNTS) {
    for (let index = 1; index <= soNguoi; index++) {
      sequence++;
      const registrationId = `-seed${String(sequence).padStart(3, '0')}`;
      registrations[registrationId] = {
        name: `VĐV ${level}${String(index).padStart(2, '0')}`,
        unit: `Phòng ${(sequence % 6) + 1}`,
        gender: sequence % 3 === 0 ? 'F' : 'M',
        selfLevel: sequence % 7 === 0 ? '' : level,
        note: sequence % 10 === 0 ? 'Đăng ký mẫu, có ghi chú' : '',
        createdAt: startTimeMs + sequence * 60000,
      };
    }
  }
  return registrations;
}

// Chưa duyệt ai: không có review, entries, players
export function buildDemoTtpmTournament(startTimeMs) {
  return { meta: { ...DEMO_TTPM_META }, registrations: buildDemoTtpmRegistrations(startTimeMs) };
}
