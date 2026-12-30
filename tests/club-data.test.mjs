import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapLegacyTournament } from '../public/js/legacy.js';
import {
  mergePlayers, countActiveRegistrations, listPublicTournaments, buildClubModel, buildRegistrationRows,
  findClubPlayerIdByName, isNameAlreadyRegistered, buildNameSuggestions, prepareRegistration,
  registrationClosedReason, describeWriteError, formatSignedPoints, sortHistoryNewestFirst, filterLeaderboard,
  describeMatchFormat, describeGroupRule, buildPageHref, buildClubTournamentT, REGISTRATION_LIMITS,
} from '../public/js/club-data.js';
import { FAKE_META, buildFakeRoster, done } from './fixtures/fake-ttpm.mjs';

// Giải cũ thu nhỏ, tên giả trùng slug với VĐV CLB giả (vdv-a01…) để thử cộng dồn điểm qua hai giải
const fakeLegacy = mapLegacyTournament({
  title: 'Giải cũ thử', date: '2026-10-04', dateText: 'Chủ nhật, 04/10/2026', venue: 'Sân thử', hours: '7h00 – 12h00', courts: 1,
  rounds: { 1: '07:00', 2: '07:20' }, courtNames: { 1: 'Sân 1' },
  events: [{ id: 'MD', name: 'Đôi Nam', groups: { A: ['A1', 'A2'] }, teams: { A1: ['VĐV A01', 'VĐV B01'], A2: ['VĐV C01', 'VĐV D01'] } }],
  matches: [
    { id: 'MD-A-1', event: 'MD', stage: 'G', label: 'Bảng A', group: 'A', round: 1, court: 1, t1: 'A1', t2: 'A2' },
    { id: 'MD-F', event: 'MD', stage: 'F', label: 'Chung kết', round: 2, court: 1, src1: { group: 'A', rank: 1 }, src2: { group: 'A', rank: 2 } },
  ],
});

const { entries: fakeEntries, players: fakePlayers } = buildFakeRoster();
const clubTournament = (meta, extra = {}) => ({ meta: { ...FAKE_META, ...meta }, ...extra });

const registration = (name, createdAt, extra = {}) => ({ name, unit: 'Phòng thử', gender: 'M', selfLevel: 'B', note: '', createdAt, ...extra });
const tournamentWithRegistrations = {
  meta: { ...FAKE_META, status: 'registration' },
  registrations: {
    '-r3': registration('VĐV Ba', 3000),
    '-r1': registration('VĐV Một', 1000),
    '-r2': registration('VĐV Hai', 2000),
    '-r4': registration('VĐV Bốn', 4000),
  },
  review: {
    '-r1': { status: 'accepted', playerId: 'vdv-mot' },
    '-r2': { status: 'rejected' },
    '-r3': { status: 'accepted', playerId: 'vdv-ba' },
  },
  entries: { 'vdv-mot': { level: 'B', slot: 7 }, 'vdv-moi': { level: 'D', slot: null } },
};

// ---------- VĐV và giải

test('gộp VĐV: /clb/players thắng từng trường, VĐV chỉ có ở giải cũ vẫn giữ', () => {
  const merged = mergePlayers(
    { 'vdv-a': { name: 'VĐV A', unit: '', gender: 'M' }, 'vdv-b': { name: 'VĐV B', unit: '', gender: 'F' } },
    { 'vdv-a': { name: 'VĐV A sửa', unit: 'Phòng 1' }, 'vdv-c': { name: 'VĐV C', unit: 'Phòng 2', gender: 'M' } },
  );
  assert.deepEqual(merged['vdv-a'], { name: 'VĐV A sửa', unit: 'Phòng 1', gender: 'M' });
  assert.deepEqual(merged['vdv-b'], { name: 'VĐV B', unit: '', gender: 'F' });
  assert.equal(merged['vdv-c'].name, 'VĐV C');
  assert.deepEqual(mergePlayers(null, undefined), {});
});

test('đếm đăng ký: bỏ người bị loại, cộng VĐV do BTC thêm, giải chưa có đăng ký thì 0', () => {
  // 3 đăng ký còn hiệu lực (r1, r3, r4) + vdv-moi do BTC thêm; vdv-mot đã gắn với r1 nên không đếm lại
  assert.equal(countActiveRegistrations(tournamentWithRegistrations), 4);
  assert.equal(countActiveRegistrations({ entries: { 'vdv-x': { level: 'A' }, 'vdv-y': { level: 'B' } } }), 2);
  assert.equal(countActiveRegistrations({ meta: FAKE_META }), 0);
  assert.equal(countActiveRegistrations(undefined), 0);
});

test('danh sách giải công khai: ẩn bản nháp, sắp theo order rồi ngày, giải cũ có mặt', () => {
  const dsGiai = listPublicTournaments({
    legacy: fakeLegacy,
    clubTournaments: {
      'giai-nhap': clubTournament({ status: 'draft', order: 9 }),
      'giai-1': clubTournament({ order: 1, date: '2026-12-29' }, { registrations: { '-r1': registration('VĐV X', 1) } }),
      'giai-2': clubTournament({ order: 2, date: '2027-01-15' }),
      'thieu-meta': { registrations: {} },
    },
    players: fakePlayers,
  });
  assert.deepEqual(dsGiai.map(giai => giai.id), ['giai-2', 'giai-1', 'evnict-2026']);
  assert.equal(dsGiai[2].isLegacy, true);
  assert.equal(dsGiai[1].registrationCount, 1);
  assert.equal(dsGiai[0].t.matches.length, 31);
});

test('giải có thể thức chưa hỗ trợ thì không dựng lịch', () => {
  assert.equal(buildClubTournamentT({ ...FAKE_META, format: 'khac' }, {}, {}), null);
  assert.equal(buildClubTournamentT(undefined, {}, {}), null);
  assert.equal(buildClubTournamentT(FAKE_META, { entries: fakeEntries }, fakePlayers).teamPlayers.DT['7-1'][0], 'vdv-a01');
});

test('mô hình CLB: điểm cộng dồn giải cũ (tỷ số ở /scores) và giải CLB', () => {
  const model = buildClubModel({
    legacy: fakeLegacy,
    legacyScores: { scores: { 'MD-A-1': done(11, 9) }, overrides: {} },
    club: {
      players: fakePlayers,
      tournaments: { 'giai-1': clubTournament({ status: 'live' }, { entries: fakeEntries, scores: { 'DT-G7-1': done(11, 0) } }) },
    },
  });
  // Giải cũ: A01+B01 thắng C01+D01 11–9; giải CLB: 7-1 (A01, D01) thắng 7-2 (B01, C01) 11–0
  assert.deepEqual(['vdv-a01', 'vdv-b01', 'vdv-c01', 'vdv-d01'].map(playerId => model.diemTheoVdv[playerId].diem), [13, -9, -13, 9]);
  assert.equal(model.bangXepHang[0].playerId, 'vdv-a01');
  assert.equal(model.bangXepHang[0].unit, 'Phòng thử');
  assert.equal(model.diemTheoVdv['vdv-a01'].soTran, 2);
});

test('mô hình CLB: chưa có dữ liệu Firebase thì vẫn có giải cũ, điểm rỗng', () => {
  const model = buildClubModel({ legacy: fakeLegacy });
  assert.deepEqual(model.tournaments.map(giai => giai.id), ['evnict-2026']);
  assert.deepEqual(model.bangXepHang, []);
  assert.deepEqual(buildClubModel().tournaments, []);
});

test('giải nháp không tính điểm dù có tỷ số', () => {
  const model = buildClubModel({
    club: { players: fakePlayers, tournaments: { nhap: clubTournament({ status: 'draft' }, { entries: fakeEntries, scores: { 'DT-G7-1': done(11, 0) } }) } },
  });
  assert.deepEqual(model.diemTheoVdv, {});
});

// ---------- Danh sách đăng ký

test('danh sách: ẩn người bị loại, trình chỉ hiện khi đã xếp, VĐV BTC mời xếp theo trình như mọi người', () => {
  const dsDong = buildRegistrationRows(tournamentWithRegistrations, { 'vdv-moi': { name: 'VĐV Mới', unit: 'Phòng 9' } });
  assert.deepEqual(dsDong.map(dong => dong.name), ['VĐV Một', 'VĐV Mới', 'VĐV Ba', 'VĐV Bốn']);
  assert.deepEqual([dsDong[0].level, dsDong[0].slotText], ['B', 'B7']);
  assert.deepEqual([dsDong[1].isInvited, dsDong[1].level, dsDong[1].slotText, dsDong[1].unit], [true, 'D', '', 'Phòng 9']);
  // Đã nhận nhưng chưa có entries, và chưa duyệt: đều chưa có trình, đứng sau người đã xếp
  assert.deepEqual([dsDong[2].level, dsDong[3].level], [null, null]);
});

test('danh sách: xếp theo trình BTC A→D, trong trình theo số bốc thăm, chưa bốc thì theo giờ đăng ký; chưa xếp trình đứng cuối', () => {
  const dsDangKy = [
    ['-c', 'VĐV C sớm', 1000, 'C', null], ['-b3', 'VĐV B số 3', 2000, 'B', 3], ['-cho1', 'VĐV chờ 1', 3000, null, null],
    ['-a', 'VĐV A', 4000, 'A', null], ['-b1', 'VĐV B số 1', 5000, 'B', 1], ['-d', 'VĐV D', 6000, 'D', null],
    ['-c2', 'VĐV C muộn', 7000, 'C', null], ['-cho0', 'VĐV chờ 0', 500, null, null],
  ];
  const tournamentNode = { meta: FAKE_META, registrations: {}, review: {}, entries: {} };
  for (const [registrationId, name, createdAt, level, slot] of dsDangKy) {
    tournamentNode.registrations[registrationId] = registration(name, createdAt);
    if (!level) continue;
    tournamentNode.review[registrationId] = { status: 'accepted', playerId: `p${registrationId}` };
    tournamentNode.entries[`p${registrationId}`] = { level, slot };
  }
  const dsDong = buildRegistrationRows(tournamentNode);
  assert.deepEqual(dsDong.map(dong => dong.name),
    ['VĐV A', 'VĐV B số 1', 'VĐV B số 3', 'VĐV C sớm', 'VĐV C muộn', 'VĐV D', 'VĐV chờ 0', 'VĐV chờ 1']);
});

test('danh sách rỗng khi giải chưa có ai', () => {
  assert.deepEqual(buildRegistrationRows({ meta: FAKE_META }), []);
  assert.deepEqual(buildRegistrationRows(undefined), []);
});

// ---------- Đăng ký

test('gắn playerId chỉ khi trùng khít đúng một VĐV CLB (bỏ qua khoảng trắng, hoa thường)', () => {
  const clubPlayers = { 'vdv-mot': { name: 'VĐV Một' }, 'vdv-trung': { name: 'VĐV Trùng' }, 'vdv-trung-2': { name: 'VĐV Trùng' } };
  assert.equal(findClubPlayerIdByName('  vđv   một ', clubPlayers), 'vdv-mot');
  assert.equal(findClubPlayerIdByName('VDV Mot', clubPlayers), null);
  assert.equal(findClubPlayerIdByName('VĐV Trùng', clubPlayers), null);
  assert.equal(findClubPlayerIdByName('', clubPlayers), null);
});

test('cảnh báo tên đã đăng ký: so không dấu, bỏ qua người bị loại', () => {
  assert.equal(isNameAlreadyRegistered(tournamentWithRegistrations, 'vdv mot'), true);
  assert.equal(isNameAlreadyRegistered(tournamentWithRegistrations, 'VĐV Hai'), false);
  assert.equal(isNameAlreadyRegistered(tournamentWithRegistrations, '   '), false);
});

test('gợi ý tên: VĐV CLB và giải cũ, bỏ trùng không dấu, sắp theo tên', () => {
  const dsTen = buildNameSuggestions({ x: { name: 'VĐV Bê' }, y: { name: 'VĐV An' } }, { z: { name: 'vdv be' }, w: { name: 'VĐV Cờ' } });
  assert.deepEqual(dsTen, ['VĐV An', 'VĐV Bê', 'VĐV Cờ']);
  assert.deepEqual(buildNameSuggestions(undefined, undefined), []);
});

test('đăng ký hợp lệ: chuẩn hoá chữ, gắn playerId khi có trong CLB, đúng các trường luật DB cho phép', () => {
  const { errors, payload } = prepareRegistration(
    { name: '  VĐV   Một ', unit: ' Phòng 1 ', gender: 'F', selfLevel: '', note: ' ghi chú ' },
    { 'vdv-mot': { name: 'VĐV Một' } },
  );
  assert.deepEqual(errors, {});
  assert.deepEqual(payload, { name: 'VĐV Một', unit: 'Phòng 1', gender: 'F', selfLevel: '', note: 'ghi chú', playerId: 'vdv-mot' });
  // Tên chỉ có ở giải cũ (không có trong /clb/players) thì không gắn playerId vì luật DB sẽ từ chối
  assert.equal('playerId' in prepareRegistration({ name: 'VĐV Lạ', unit: 'P', gender: 'M', selfLevel: 'A' }, {}).payload, false);
});

test('đăng ký sát giới hạn độ dài vẫn hợp lệ', () => {
  const { errors, payload } = prepareRegistration({
    name: 'a'.repeat(REGISTRATION_LIMITS.nameMax), unit: 'u', gender: 'M', selfLevel: 'D', note: 'n'.repeat(REGISTRATION_LIMITS.noteMax),
  }, {});
  assert.deepEqual(errors, {});
  assert.equal(payload.name.length, 60);
});

test('đăng ký thiếu hoặc quá dài thì báo lỗi từng ô, không có payload', () => {
  const { errors, payload } = prepareRegistration({ name: 'A', unit: ' ', gender: 'X', selfLevel: null, note: 'n'.repeat(201) }, {});
  assert.equal(payload, null);
  assert.deepEqual(Object.keys(errors).sort(), ['gender', 'name', 'note', 'selfLevel', 'unit']);
  assert.match(errors.name, /ít nhất 2/);
  assert.equal(prepareRegistration({ name: '   ' }, {}).errors.name, 'Nhập họ tên.');
  assert.equal(errors.unit, 'Nhập phòng/đơn vị.');
  assert.match(prepareRegistration({ name: 'b'.repeat(61), unit: 'u'.repeat(41), gender: 'M', selfLevel: 'A' }, {}).errors.unit, /tối đa 40/);
});

test('lý do khoá form theo trạng thái giải', () => {
  assert.equal(registrationClosedReason({ status: 'registration' }), null);
  assert.match(registrationClosedReason({ status: 'closed' }), /đóng đăng ký/);
  assert.match(registrationClosedReason({ status: 'done' }), /kết thúc/);
  assert.match(registrationClosedReason(undefined), /chưa mở/);
});

test('lỗi ghi: bị luật từ chối khác với mất mạng', () => {
  assert.match(describeWriteError({ code: 'PERMISSION_DENIED', message: 'permission_denied at /clb' }), /không nhận/);
  assert.match(describeWriteError(new Error('PERMISSION_DENIED: Permission denied')), /không nhận/);
  assert.match(describeWriteError(new Error('network')), /mất mạng/);
  assert.match(describeWriteError(undefined), /mất mạng/);
});

// ---------- Hiển thị

test('điểm có dấu: +11, −5, 0', () => {
  assert.deepEqual([formatSignedPoints(11), formatSignedPoints(-5), formatSignedPoints(0), formatSignedPoints(undefined)], ['+11', '−5', '0', '0']);
});

test('lịch sử mới nhất trước: theo ngày giải rồi lượt', () => {
  const lichSu = [
    { tournamentId: 'cu', tournamentDate: '2026-10-04', round: 1, matchId: 'a' },
    { tournamentId: 'moi', tournamentDate: '2026-12-29', round: 1, matchId: 'b' },
    { tournamentId: 'moi', tournamentDate: '2026-12-29', round: 7, matchId: 'c' },
  ];
  assert.deepEqual(sortHistoryNewestFirst(lichSu).map(entry => entry.matchId), ['c', 'b', 'a']);
  assert.equal(lichSu[0].matchId, 'a'); // không sửa mảng gốc
  assert.deepEqual(sortHistoryNewestFirst(undefined), []);
});

test('tìm trong bảng điểm theo tên hoặc phòng, không dấu', () => {
  const dsDong = [{ name: 'VĐV Đức', unit: 'Phòng Kỹ thuật' }, { name: 'VĐV Hà', unit: 'Phòng 2' }];
  assert.deepEqual(filterLeaderboard(dsDong, 'duc').map(dong => dong.name), ['VĐV Đức']);
  assert.deepEqual(filterLeaderboard(dsDong, 'ky thuat').map(dong => dong.name), ['VĐV Đức']);
  assert.equal(filterLeaderboard(dsDong, '  ').length, 2);
  assert.deepEqual(filterLeaderboard(dsDong, 'xyz'), []);
});

test('mô tả thể thức: giải cũ giữ nguyên câu cũ, ttpm16 nói rõ không cần cách 2 và nhất, nhì bảng đi tiếp', () => {
  assert.equal(describeMatchFormat(fakeLegacy.t), 'Vòng bảng chạm 11, loại trực tiếp chạm 15');
  assert.equal(describeGroupRule(fakeLegacy.t),
    'Thắng được 3 điểm. Bằng điểm thì xét hiệu số, rồi tổng điểm ghi được. Nhất và nhì mỗi bảng (dòng tô màu) vào vòng loại trực tiếp.');
  const ttpm = buildClubTournamentT(FAKE_META, {}, {});
  assert.equal(describeMatchFormat(ttpm), 'Vòng bảng chạm 11 (không cần cách 2), loại trực tiếp chạm 11');
  assert.match(describeGroupRule(ttpm), /đối đầu.*Nhất và nhì mỗi bảng/);
});

test('link giữa các trang giữ ?demo, mã hoá tham số, bỏ tham số rỗng', () => {
  assert.equal(buildPageHref('giai', { id: 'ttpm-2026' }, { isDemo: true, hash: 'list' }), 'giai.html?id=ttpm-2026&demo#list');
  assert.equal(buildPageHref('index', {}, { isDemo: true }), './?demo');
  assert.equal(buildPageHref('vdv', { id: 'a b&c' }), 'vdv.html?id=a%20b%26c');
  assert.equal(buildPageHref('bxh', { q: '' }), 'bxh.html');
  assert.equal(buildPageHref('khong-co'), './');
});
