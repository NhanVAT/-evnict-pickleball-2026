import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPathUpdates } from '../public/js/store.js';
import { buildDemoTtpmTournament, DEMO_TTPM_TOURNAMENT_ID } from '../public/js/demo-seed.js';
import { compareTournaments } from '../public/js/tournament-builder.js';
import { LEGACY_ORDER } from '../public/js/legacy.js';

test('multi-path update kiểu Firebase: ghi đè node, xoá bằng null, dọn node rỗng', () => {
  const clb = { players: { 'vdv-01': { name: 'VĐV 01', unit: 'Phòng 1' } } };
  applyPathUpdates(clb, {
    'players/vdv-01': { name: 'VĐV 01 mới' },
    'tournaments/giai-1/review/-r1': { status: 'accepted', playerId: 'vdv-01' },
    'tournaments/giai-1/entries/vdv-01': { level: 'B', slot: null },
  });
  assert.deepEqual(clb, {
    players: { 'vdv-01': { name: 'VĐV 01 mới' } },
    tournaments: { 'giai-1': { review: { '-r1': { status: 'accepted', playerId: 'vdv-01' } }, entries: { 'vdv-01': { level: 'B' } } } },
  });
  applyPathUpdates(clb, { 'tournaments/giai-1/review/-r1': null, 'tournaments/giai-1/entries/vdv-01': null });
  assert.deepEqual(clb, { players: { 'vdv-01': { name: 'VĐV 01 mới' } } });
});

test('dữ liệu mẫu ttpm: 34 đăng ký chưa duyệt, hợp luật /clb, tên giả', () => {
  const tournament = buildDemoTtpmTournament(1767000000000);
  const dsDangKy = Object.values(tournament.registrations);
  assert.equal(DEMO_TTPM_TOURNAMENT_ID, 'ttpm-2026');
  assert.deepEqual([tournament.meta.status, tournament.meta.capacity, tournament.meta.format, tournament.meta.date],
    ['registration', 32, 'ttpm16', '2027-01-12']);
  assert.equal(dsDangKy.length, 34);
  assert.deepEqual(Object.keys(tournament).sort(), ['meta', 'registrations']);
  for (const dangKy of dsDangKy) {
    assert.match(dangKy.name, /^VĐV [A-D]\d{2}$/);
    assert.ok(dangKy.unit.length >= 1 && dangKy.unit.length <= 40);
    assert.ok(['M', 'F'].includes(dangKy.gender));
    assert.ok(['', 'A', 'B', 'C', 'D'].includes(dangKy.selfLevel));
    assert.ok(dangKy.note.length <= 200);
    assert.equal(dangKy.playerId, undefined);
  }
  assert.ok(new Set(dsDangKy.map(dangKy => dangKy.gender)).size === 2);
  assert.ok(new Set(dsDangKy.map(dangKy => dangKy.selfLevel)).size === 5);
  // Giải mẫu đứng trước giải lưu trữ EVNICT 2026
  assert.deepEqual([{ id: 'cu', order: LEGACY_ORDER }, { id: 'mau', ...tournament.meta }].sort(compareTournaments).map(giai => giai.id), ['mau', 'cu']);
});
