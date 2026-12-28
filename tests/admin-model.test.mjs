import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  drawEmptySlots, buildDrawUpdate, buildClearDrawUpdate, checkFinishScore, randomIndexFromCrypto,
  suggestPlayersByName, chooseNewPlayerId, buildAcceptRegistrationUpdate, buildAddInvitedPlayerUpdate,
  buildUndoAcceptUpdate, buildRejectRegistrationUpdate, buildChangeLevelUpdate, buildLegacyImportUpdate,
  countEntriesByLevel, createTournament, buildPlayerRecord, buildPlayerChoices,
} from '../public/js/admin-model.js';
import { scoringRuleOf } from '../public/js/engine.js';
import { TTPM16_FORMAT, TTPM16_LEVEL_QUOTA } from '../public/js/tournament-builder.js';
import { applyPathUpdates } from '../public/js/store.js';

const pickFirstIndex = () => 0;
const pickLastIndex = soLuong => soLuong - 1;

function buildEntries(soVdvTheoTrinh, slotCoSan = {}) {
  const entries = {};
  for (const [level, soVdv] of Object.entries(soVdvTheoTrinh)) {
    for (let index = 1; index <= soVdv; index++) {
      const playerId = `vdv-${level.toLowerCase()}${String(index).padStart(2, '0')}`;
      entries[playerId] = { level, slot: slotCoSan[playerId] ?? null };
    }
  }
  return entries;
}

test('bốc thăm: điền đủ ô trống mỗi nhóm, số không trùng, nằm trong cơ cấu', () => {
  const entries = buildEntries(TTPM16_LEVEL_QUOTA);
  const { slotTheoPlayerId, dsPlayerIdThieuO } = drawEmptySlots(entries);
  assert.equal(Object.keys(slotTheoPlayerId).length, 32);
  assert.deepEqual(dsPlayerIdThieuO, []);
  for (const [level, quota] of Object.entries(TTPM16_LEVEL_QUOTA)) {
    const dsSlot = Object.entries(slotTheoPlayerId).filter(([playerId]) => entries[playerId].level === level).map(([, slot]) => slot);
    assert.deepEqual([...dsSlot].sort((a, b) => a - b), Array.from({ length: quota }, (_, index) => index + 1));
  }
});

test('bốc thăm: không đè người đã có số (kể cả số trùng), chỉ dùng ô còn trống', () => {
  const entries = buildEntries({ A: 3, B: 3 }, { 'vdv-a01': 2, 'vdv-b01': 5, 'vdv-b02': 5 });
  const { slotTheoPlayerId } = drawEmptySlots(entries, pickFirstIndex);
  assert.deepEqual(slotTheoPlayerId, { 'vdv-a02': 1, 'vdv-a03': 3, 'vdv-b03': 1 });
  const { slotTheoPlayerId: slotChonCuoi } = drawEmptySlots(entries, pickLastIndex);
  assert.equal(slotChonCuoi['vdv-b03'], 13);
  assert.equal(slotChonCuoi['vdv-a01'], undefined);
});

test('bốc thăm: nhóm dư người thì người không còn ô được báo lại, không ghi số', () => {
  const entries = buildEntries({ A: 4, D: 0 });
  const { slotTheoPlayerId, dsPlayerIdThieuO } = drawEmptySlots(entries, pickFirstIndex);
  assert.deepEqual(slotTheoPlayerId, { 'vdv-a01': 1, 'vdv-a02': 2, 'vdv-a03': 3 });
  assert.deepEqual(dsPlayerIdThieuO, ['vdv-a04']);
  assert.deepEqual(drawEmptySlots({}), { slotTheoPlayerId: {}, dsPlayerIdThieuO: [] });
});

test('bốc thăm 34 VĐV thiếu B (B12, C16): nhóm C có 16 ô, không ai bị báo dư', () => {
  const entries = buildEntries({ A: 3, B: 12, C: 16, D: 3 });
  const { slotTheoPlayerId, dsPlayerIdThieuO } = drawEmptySlots(entries);
  const dsOC = Object.keys(slotTheoPlayerId).filter(playerId => entries[playerId].level === 'C').map(playerId => slotTheoPlayerId[playerId]);
  assert.deepEqual([...dsOC].sort((a, b) => a - b), Array.from({ length: 16 }, (_, index) => index + 1));
  assert.deepEqual(dsPlayerIdThieuO, []);
});

test('bốc thăm: update chỉ ghi slot; xoá bốc thăm chỉ đụng người đã có số', () => {
  assert.deepEqual(buildDrawUpdate('giai-thu', { 'vdv-a01': 2 }), { 'tournaments/giai-thu/entries/vdv-a01/slot': 2 });
  const entries = { 'vdv-a01': { level: 'A', slot: 2 }, 'vdv-a02': { level: 'A', slot: null } };
  assert.deepEqual(buildClearDrawUpdate('giai-thu', entries), { 'tournaments/giai-thu/entries/vdv-a01/slot': null });
});

test('số ngẫu nhiên crypto nằm trong khoảng và phủ đủ giá trị', () => {
  const dsGiaTri = new Set(Array.from({ length: 400 }, () => randomIndexFromCrypto(3)));
  assert.deepEqual([...dsGiaTri].sort(), [0, 1, 2]);
});

test('luật kết thúc ttpm16 vòng bảng: chạm 11, không cần cách 2', () => {
  const rule = scoringRuleOf(TTPM16_FORMAT, 'G');
  assert.equal(checkFinishScore({ s1: 11, s2: 10 }, rule).isFinishable, true);
  assert.equal(checkFinishScore({ s1: 3, s2: 11 }, rule).isFinishable, true);
  assert.deepEqual(checkFinishScore({ s1: 10, s2: 10 }, rule), { isFinishable: false, lyDo: 'Tỷ số đang hòa' });
  assert.equal(checkFinishScore({ s1: 10, s2: 8 }, rule).isFinishable, false);
  assert.equal(checkFinishScore({ s1: 12, s2: 10 }, rule).isFinishable, false);
  assert.equal(checkFinishScore(null, rule).isFinishable, false);
});

test('luật kết thúc ttpm16 bán kết/chung kết: chạm 11 cách 2', () => {
  const rule = scoringRuleOf(TTPM16_FORMAT, 'SF');
  assert.equal(checkFinishScore({ s1: 11, s2: 9 }, rule).isFinishable, true);
  assert.equal(checkFinishScore({ s1: 10, s2: 12 }, rule).isFinishable, true);
  assert.equal(checkFinishScore({ s1: 15, s2: 13 }, rule).isFinishable, true);
  assert.deepEqual(checkFinishScore({ s1: 11, s2: 10 }, rule), { isFinishable: false, lyDo: 'Phải hơn cách biệt 2 điểm' });
  assert.equal(checkFinishScore({ s1: 13, s2: 10 }, rule).isFinishable, false);
  assert.equal(checkFinishScore({ s1: 11, s2: 0 }, scoringRuleOf(TTPM16_FORMAT, 'F')).isFinishable, true);
});

const CLUB_PLAYERS = { 'vdv-mot': { name: 'VĐV Một', unit: 'Phòng 1', gender: 'M' } };
const LEGACY_PLAYERS = { 'vdv-mot': { name: 'VĐV Một', unit: '', gender: 'M' }, 'vdv-hai': { name: 'VĐV Hai', unit: '', gender: 'F' } };

test('gợi ý VĐV theo tên chuẩn hoá: CLB trước, giải cũ chưa vào CLB sau', () => {
  assert.deepEqual(suggestPlayersByName('  vdv   mot ', CLUB_PLAYERS, LEGACY_PLAYERS),
    [{ playerId: 'vdv-mot', name: 'VĐV Một', unit: 'Phòng 1', isInClub: true }]);
  assert.deepEqual(suggestPlayersByName('VĐV Hai', CLUB_PLAYERS, LEGACY_PLAYERS),
    [{ playerId: 'vdv-hai', name: 'VĐV Hai', unit: '', isInClub: false }]);
  assert.deepEqual(suggestPlayersByName('', CLUB_PLAYERS, LEGACY_PLAYERS), []);
  assert.deepEqual(suggestPlayersByName('VĐV Ba', CLUB_PLAYERS, LEGACY_PLAYERS), []);
});

test('mã VĐV mới: trùng VĐV giải cũ chưa vào CLB thì dùng slug đó, còn lại tránh mọi mã đã có', () => {
  assert.deepEqual(chooseNewPlayerId('VĐV Hai', CLUB_PLAYERS, LEGACY_PLAYERS), { playerId: 'vdv-hai', isLegacyHistory: true });
  assert.deepEqual(chooseNewPlayerId('VĐV Một', CLUB_PLAYERS, LEGACY_PLAYERS), { playerId: 'vdv-mot-2', isLegacyHistory: false });
  assert.deepEqual(chooseNewPlayerId('VĐV Ba', CLUB_PLAYERS, LEGACY_PLAYERS), { playerId: 'vdv-ba', isLegacyHistory: false });
  assert.deepEqual(chooseNewPlayerId('VĐV Một', { ...CLUB_PLAYERS, 'vdv-mot-2': { name: 'VĐV Một' } }, {}), { playerId: 'vdv-mot-3', isLegacyHistory: false });
});

test('lựa chọn khi nhận: VĐV CLB, VĐV giải cũ (slug cũ) và người mới trùng tên lấy hậu tố', () => {
  assert.deepEqual(buildPlayerChoices('VĐV Hai', CLUB_PLAYERS, LEGACY_PLAYERS).map(luaChon => [luaChon.kind, luaChon.playerId]),
    [['legacy', 'vdv-hai'], ['new', 'vdv-hai-2']]);
  assert.deepEqual(buildPlayerChoices('vdv một', CLUB_PLAYERS, LEGACY_PLAYERS).map(luaChon => [luaChon.kind, luaChon.playerId]),
    [['club', 'vdv-mot'], ['new', 'vdv-mot-2']]);
  assert.deepEqual(buildPlayerChoices('VĐV Ba', CLUB_PLAYERS, LEGACY_PLAYERS),
    [{ playerId: 'vdv-ba', name: 'VĐV Ba', unit: '', kind: 'new' }]);
});

test('nhận đăng ký: review + VĐV mới + entry chưa bốc thăm trong một update', () => {
  const newPlayer = buildPlayerRecord({ name: ' VĐV  Ba ', unit: 'Phòng 2', gender: 'F' }, 1700000000000);
  const updates = buildAcceptRegistrationUpdate({ tournamentId: 'giai-thu', registrationId: '-r1', playerId: 'vdv-ba', newPlayer, level: 'C', entries: {} });
  assert.deepEqual(updates, {
    'tournaments/giai-thu/review/-r1': { status: 'accepted', playerId: 'vdv-ba' },
    'tournaments/giai-thu/entries/vdv-ba': { level: 'C', slot: null },
    'players/vdv-ba': { name: 'VĐV Ba', unit: 'Phòng 2', gender: 'F', createdAt: 1700000000000 },
  });
  const updateGanVdvCo = buildAcceptRegistrationUpdate({ tournamentId: 'giai-thu', registrationId: '-r2', playerId: 'vdv-mot', newPlayer: null, level: 'A', entries: {} });
  assert.equal(updateGanVdvCo['players/vdv-mot'], undefined);
  assert.equal(Object.keys(updateGanVdvCo).length, 2);
});

test('nhận đăng ký: từ chối khi thiếu trình, thiếu VĐV hoặc VĐV đã có trong giải', () => {
  const base = { tournamentId: 'giai-thu', registrationId: '-r1', playerId: 'vdv-mot', newPlayer: null, level: 'B', entries: {} };
  assert.throws(() => buildAcceptRegistrationUpdate({ ...base, level: '' }), /trình/);
  assert.throws(() => buildAcceptRegistrationUpdate({ ...base, playerId: '' }), /Chưa chọn VĐV/);
  assert.throws(() => buildAcceptRegistrationUpdate({ ...base, entries: { 'vdv-mot': { level: 'B', slot: 1 } } }), /đã có/);
  assert.throws(() => buildAddInvitedPlayerUpdate({ ...base, level: 'E' }), /trình/);
});

test('huỷ nhận, loại, đổi trình, VĐV mời: đúng đường dẫn và áp được lên /clb', () => {
  const clb = { tournaments: { 'giai-thu': { entries: { 'vdv-mot': { level: 'B', slot: 4 } }, review: { '-r1': { status: 'accepted', playerId: 'vdv-mot' } } } } };
  applyPathUpdates(clb, buildChangeLevelUpdate('giai-thu', 'vdv-mot', 'C'));
  assert.deepEqual(clb.tournaments['giai-thu'].entries['vdv-mot'], { level: 'C' });
  applyPathUpdates(clb, buildUndoAcceptUpdate('giai-thu', '-r1', 'vdv-mot'));
  assert.deepEqual(clb, {});
  assert.deepEqual(buildUndoAcceptUpdate('giai-thu', null, 'vdv-mot'), { 'tournaments/giai-thu/entries/vdv-mot': null });
  assert.deepEqual(buildRejectRegistrationUpdate('giai-thu', '-r9'), { 'tournaments/giai-thu/review/-r9': { status: 'rejected' } });
  assert.deepEqual(buildAddInvitedPlayerUpdate({ tournamentId: 'giai-thu', playerId: 'vdv-mot', newPlayer: null, level: 'D', entries: {} }),
    { 'tournaments/giai-thu/entries/vdv-mot': { level: 'D', slot: null } });
});

test('ghi VĐV giải cũ vào CLB: chỉ thêm người chưa có, giữ nguyên hồ sơ đã có', () => {
  const { updates, soVdvThem } = buildLegacyImportUpdate(LEGACY_PLAYERS, CLUB_PLAYERS, 123);
  assert.equal(soVdvThem, 1);
  assert.deepEqual(updates, { 'players/vdv-hai': { name: 'VĐV Hai', unit: '', gender: 'F', createdAt: 123 } });
  assert.deepEqual(buildLegacyImportUpdate(LEGACY_PLAYERS, LEGACY_PLAYERS, 123), { updates: {}, soVdvThem: 0 });
  assert.deepEqual(buildLegacyImportUpdate({}, {}, 123), { updates: {}, soVdvThem: 0 });
});

test('đếm theo trình so với cơ cấu A3/B13/C13/D3', () => {
  const counts = countEntriesByLevel(buildEntries({ A: 4, B: 13, C: 10 }));
  assert.deepEqual(counts.A, { soVdv: 4, quota: 3, chenhLech: 1 });
  assert.deepEqual(counts.B, { soVdv: 13, quota: 13, chenhLech: 0 });
  assert.deepEqual(counts.C, { soVdv: 10, quota: 13, chenhLech: -3 });
  assert.deepEqual(counts.D, { soVdv: 0, quota: 3, chenhLech: -3 });
  assert.equal(countEntriesByLevel(undefined).A.soVdv, 0);
});

test('đếm theo trình 33 VĐV (B12, C15): số ô C thành 16 để ghép 2 cặp C–C, báo thiếu 1', () => {
  const counts = countEntriesByLevel(buildEntries({ A: 3, B: 12, C: 15, D: 3 }));
  assert.deepEqual(counts.B, { soVdv: 12, quota: 12, chenhLech: 0 });
  assert.deepEqual(counts.C, { soVdv: 15, quota: 16, chenhLech: -1 });
});

test('tạo giải: mã slug duy nhất (kể cả mã giải cũ), order = lớn nhất + 1, trạng thái nháp', () => {
  const tournaments = { 'giai-mua-xuan': { meta: { order: 1 } }, 'giai-khac': { meta: { order: 4 } } };
  const { tournamentId, meta } = createTournament('  Giải mùa Xuân ', tournaments);
  assert.equal(tournamentId, 'giai-mua-xuan-2');
  assert.deepEqual(meta, { name: 'Giải mùa Xuân', date: '', dateText: '', venue: '', hours: '', status: 'draft', capacity: 32, format: 'ttpm16', order: 5 });
  assert.equal(createTournament('EVNICT 2026', {}, ['evnict-2026']).tournamentId, 'evnict-2026-2');
  assert.equal(createTournament('Giải đầu', {}).meta.order, 1);
  assert.throws(() => createTournament(' ', {}), /ít nhất 2 ký tự/);
});
