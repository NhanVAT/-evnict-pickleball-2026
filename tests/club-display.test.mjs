import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  initialsOf, avatarColorIndexOf, parseStartTime, tournamentStartMs, countdownParts, winRatePercent,
  cumulativePointSeries, buildChartPoints, summarizeClub, pickFeaturedTournament, dateBadgeParts, formatIsoDateVi, AVATAR_PALETTE_SIZE,
} from '../public/js/club-display.js';

test('initialsOf: chữ đầu của từ đầu và từ cuối, viết hoa', () => {
  assert.equal(initialsOf('VĐV A01'), 'VA');
  assert.equal(initialsOf('  người   thử   ba  '), 'NB');
  assert.equal(initialsOf('Đạt'), 'Đ');
});

test('initialsOf: tên rỗng hoặc null ra dấu hỏi', () => {
  assert.equal(initialsOf(''), '?');
  assert.equal(initialsOf(null), '?');
});

test('avatarColorIndexOf: cùng mã luôn cùng màu, nằm trong bảng màu', () => {
  const mauLanDau = avatarColorIndexOf('vdv-a01');
  assert.equal(avatarColorIndexOf('vdv-a01'), mauLanDau);
  for (const playerId of ['vdv-a01', 'vdv-b02', 'vdv-c03', '', null]) {
    const colorIndex = avatarColorIndexOf(playerId);
    assert.ok(Number.isInteger(colorIndex) && colorIndex >= 0 && colorIndex < AVATAR_PALETTE_SIZE);
  }
});

test('avatarColorIndexOf: các mã khác nhau trải ra nhiều màu', () => {
  const dsMau = new Set(Array.from({ length: 32 }, (_, index) => avatarColorIndexOf(`vdv-x${index}`)));
  assert.ok(dsMau.size >= 5, `chỉ có ${dsMau.size} màu`);
});

test('parseStartTime: đọc giờ bắt đầu theo nhiều cách viết', () => {
  assert.deepEqual(parseStartTime('16h00 – 19h00'), { gio: 16, phut: 0 });
  assert.deepEqual(parseStartTime('7h30 - 12h'), { gio: 7, phut: 30 });
  assert.deepEqual(parseStartTime('16:45'), { gio: 16, phut: 45 });
  assert.deepEqual(parseStartTime('8h'), { gio: 8, phut: 0 });
});

test('parseStartTime: không có giờ hoặc giờ vô lý thì null', () => {
  assert.equal(parseStartTime(''), null);
  assert.equal(parseStartTime('Cả ngày'), null);
  assert.equal(parseStartTime('25h00'), null);
});

test('tournamentStartMs: ngày + giờ bắt đầu theo giờ Việt Nam (UTC+7)', () => {
  const startMs = tournamentStartMs({ date: '2027-01-12', hours: '16h00 – 19h00' });
  assert.equal(new Date(startMs).toISOString(), '2027-01-12T09:00:00.000Z');
});

test('tournamentStartMs: thiếu giờ lấy 0h00; sai ngày thì null', () => {
  assert.equal(new Date(tournamentStartMs({ date: '2027-01-12' })).toISOString(), '2027-01-11T17:00:00.000Z');
  assert.equal(tournamentStartMs({ date: '12/01/2027', hours: '16h' }), null);
  assert.equal(tournamentStartMs(null), null);
});

test('dateBadgeParts: tách ngày, tháng, năm cho ô lịch', () => {
  assert.deepEqual(dateBadgeParts('2027-01-12'), { ngay: '12', thang: 'Th 1', nam: '2027' });
  assert.deepEqual(dateBadgeParts('2026-11-05'), { ngay: '05', thang: 'Th 11', nam: '2026' });
});

test('dateBadgeParts: rỗng hoặc sai định dạng thì null', () => {
  assert.equal(dateBadgeParts(''), null);
  assert.equal(dateBadgeParts('12/01/2027'), null);
  assert.equal(dateBadgeParts(undefined), null);
});

test('formatIsoDateVi: đổi sang ngày/tháng/năm, chuỗi lạ giữ nguyên', () => {
  assert.equal(formatIsoDateVi('2027-01-12'), '12/01/2027');
  assert.equal(formatIsoDateVi('sắp công bố'), 'sắp công bố');
  assert.equal(formatIsoDateVi(null), '');
});

test('countdownParts: tách ngày, giờ, phút, giây còn lại', () => {
  const nowMs = Date.UTC(2026, 11, 25, 3, 0, 0);
  const targetMs = nowMs + ((2 * 24 + 5) * 3600 + 7 * 60 + 9) * 1000;
  assert.deepEqual(countdownParts(targetMs, nowMs), { isPast: false, ngay: 2, gio: 5, phut: 7, giay: 9 });
});

test('countdownParts: đúng mốc hoặc đã qua thì isPast và mọi phần bằng 0', () => {
  assert.deepEqual(countdownParts(1000, 1000), { isPast: true, ngay: 0, gio: 0, phut: 0, giay: 0 });
  assert.deepEqual(countdownParts(1000, 99999), { isPast: true, ngay: 0, gio: 0, phut: 0, giay: 0 });
});

test('winRatePercent: làm tròn, chưa đấu thì 0', () => {
  assert.equal(winRatePercent(2, 3), 67);
  assert.equal(winRatePercent(5, 5), 100);
  assert.equal(winRatePercent(0, 0), 0);
});

test('cumulativePointSeries: bắt đầu từ 0, cộng dồn delta theo thứ tự', () => {
  assert.deepEqual(cumulativePointSeries([{ delta: 5 }, { delta: -8 }, { delta: 2 }]), [0, 5, -3, -1]);
  assert.deepEqual(cumulativePointSeries([]), [0]);
  assert.deepEqual(cumulativePointSeries(null), [0]);
});

test('buildChartPoints: trục y chứa 0, điểm cao nhất ở trên, trải đều theo x', () => {
  const { points, zeroY } = buildChartPoints([0, 10, -10], { width: 100, height: 40, padding: 0 });
  assert.deepEqual(points.map(point => point.x), [0, 50, 100]);
  assert.deepEqual(points.map(point => point.y), [20, 0, 40]);
  assert.equal(zeroY, 20);
});

test('buildChartPoints: toàn giá trị dương vẫn có đường 0 ở đáy; dưới 2 giá trị thì rỗng', () => {
  const { points, zeroY } = buildChartPoints([0, 4, 8], { width: 20, height: 10, padding: 1 });
  assert.equal(zeroY, 9);
  assert.equal(points[2].y, 1);
  assert.deepEqual(buildChartPoints([3], { width: 20, height: 10 }).points, []);
  assert.deepEqual(buildChartPoints([0, 0], { width: 20, height: 10 }).points.map(point => point.y), [5, 5]);
});

test('summarizeClub: đếm VĐV, giải, trận (không đếm trùng 4 người của một trận), tổng điểm cộng', () => {
  const tranThang = { tournamentId: 'giai-thu', matchId: 'M1', delta: 6 };
  const tranThua = { tournamentId: 'giai-thu', matchId: 'M1', delta: -6 };
  const model = {
    players: { a: {}, b: {}, c: {}, d: {}, e: {} },
    tournaments: [{ id: 'giai-thu' }, { id: 'giai-khac' }],
    diemTheoVdv: {
      a: { lichSu: [tranThang, { tournamentId: 'giai-thu', matchId: 'M2', delta: -3 }] },
      b: { lichSu: [tranThang] },
      c: { lichSu: [tranThua, { tournamentId: 'giai-thu', matchId: 'M2', delta: 3 }] },
      d: { lichSu: [tranThua] },
    },
  };
  assert.deepEqual(summarizeClub(model), { soVdv: 5, soGiai: 2, soTranDaDau: 2, tongDiemDaTrao: 15 });
});

test('summarizeClub: mô hình rỗng ra toàn 0', () => {
  assert.deepEqual(summarizeClub(null), { soVdv: 0, soGiai: 0, soTranDaDau: 0, tongDiemDaTrao: 0 });
});

test('pickFeaturedTournament: ưu tiên đang đấu, rồi mở đăng ký sớm nhất; bỏ giải lưu trữ và đã kết thúc', () => {
  const giai = (id, status, date, extra = {}) => ({ id, isLegacy: false, meta: { status, date, hours: '8h00' }, ...extra });
  const dsGiai = [
    giai('xong', 'done', '2027-01-01'),
    giai('mo-muon', 'registration', '2027-03-01'),
    giai('mo-som', 'registration', '2027-02-01'),
    giai('luu-tru', 'live', '2026-10-01', { isLegacy: true }),
  ];
  assert.equal(pickFeaturedTournament(dsGiai).id, 'mo-som');
  assert.equal(pickFeaturedTournament([...dsGiai, giai('dang-dau', 'live', '2027-05-01')]).id, 'dang-dau');
});

test('pickFeaturedTournament: không có ứng viên thì null', () => {
  assert.equal(pickFeaturedTournament([]), null);
  assert.equal(pickFeaturedTournament([{ id: 'x', isLegacy: false, meta: { status: 'done' } }]), null);
  assert.equal(pickFeaturedTournament(undefined), null);
});
