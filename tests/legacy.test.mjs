import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapLegacyTournament, loadLegacyTournament, LEGACY_TOURNAMENT_ID, LEGACY_DATA_URL } from '../public/js/legacy.js';
import { buildView } from '../public/js/engine.js';

// Giải cũ thu nhỏ với tên giả; VĐV 01 đánh cả Đôi Nam và Nam - Nữ
const fakeLegacy = {
  title: 'Giải cũ thử', date: '2026-10-04', dateText: 'Chủ nhật, 04/10/2026', venue: 'Sân thử', hours: '7h00 – 12h00', courts: 1,
  rounds: { 1: '07:00' }, courtNames: { 1: 'Sân 1' },
  events: [
    { id: 'MD', name: 'Đôi Nam', groups: { A: ['A1', 'A2'] }, teams: { A1: ['VĐV 01', 'VĐV 02'], A2: ['VĐV 03', 'VĐV  04'] } },
    { id: 'XD', name: 'Đôi Nam - Nữ', groups: { A: ['A1', 'A2'] }, teams: { A1: ['VĐV 01', 'VĐV 05'], A2: ['VĐV 03', 'VĐV 06'] } },
  ],
  matches: [],
};

test('ánh xạ VĐV sang playerId theo slug, cùng tên là cùng người', () => {
  const legacy = mapLegacyTournament(fakeLegacy);
  assert.equal(legacy.id, LEGACY_TOURNAMENT_ID);
  assert.equal(legacy.id, 'evnict-2026');
  assert.deepEqual(legacy.t.teamPlayers, {
    MD: { A1: ['vdv-01', 'vdv-02'], A2: ['vdv-03', 'vdv-04'] },
    XD: { A1: ['vdv-01', 'vdv-05'], A2: ['vdv-03', 'vdv-06'] },
  });
  assert.equal(Object.keys(legacy.players).length, 6);
  assert.deepEqual(legacy.players['vdv-04'], { name: 'VĐV 04', unit: '', gender: 'M' });
  assert.equal(legacy.players['vdv-05'].gender, 'F');
});

test('meta của giải lưu trữ và không sửa đối tượng gốc', () => {
  const legacy = mapLegacyTournament(fakeLegacy);
  assert.deepEqual([legacy.meta.name, legacy.meta.date, legacy.meta.status, legacy.meta.order], ['Giải cũ thử', '2026-10-04', 'done', 0]);
  assert.equal(fakeLegacy.teamPlayers, undefined);
  assert.equal(legacy.t.events, fakeLegacy.events);
});

test('nạp qua hàm fetch truyền vào, đúng đường dẫn file tĩnh', async () => {
  const dsUrlDaDoc = [];
  const legacy = await loadLegacyTournament(async url => { dsUrlDaDoc.push(url); return fakeLegacy; });
  assert.deepEqual(dsUrlDaDoc, [LEGACY_DATA_URL]);
  assert.equal(legacy.t.teamPlayers.MD.A1[0], 'vdv-01');
});

test('tournament.json thật: mọi cặp đủ 2 mã, engine vẫn dựng view như cũ', () => {
  const realT = JSON.parse(readFileSync(new URL('../public/data/tournament.json', import.meta.url), 'utf8'));
  const legacy = mapLegacyTournament(realT);
  for (const ev of realT.events) {
    for (const code of Object.keys(ev.teams)) {
      const playerIds = legacy.t.teamPlayers[ev.id][code];
      assert.ok(playerIds.length === 2 && playerIds.every(playerId => /^[a-z0-9-]+$/.test(playerId)), `${ev.id} ${code}`);
    }
  }
  assert.equal(buildView(legacy.t).matches.length, 62);
});
