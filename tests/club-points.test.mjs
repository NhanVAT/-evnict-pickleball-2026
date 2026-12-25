import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildView, forfeitScore } from '../public/js/engine.js';
import { buildTtpm16 } from '../public/js/tournament-builder.js';
import { collectMatchResults, tinhDiemClb, xepHangClb, playerIdsOfTeam } from '../public/js/club-points.js';
import { mapLegacyTournament } from '../public/js/legacy.js';
import { FAKE_META, buildFakeRoster, done } from './fixtures/fake-ttpm.mjs';

const { entries, players } = buildFakeRoster();
const t = buildTtpm16(FAKE_META, entries, players);
const matchOf = id => t.matches.find(match => match.id === id);
const giaiCua = (id, scores, tournament = t) => ({ id, name: `Giải ${id}`, date: '2026-12-29', t: tournament, view: buildView(tournament, scores) });
const diemCua = (scores, tournament = t) => tinhDiemClb(collectMatchResults([giaiCua('giai-1', scores, tournament)]));

// 7-1 = A1 + D1, 7-2 = B1 + C1, 7-3 = B2 + C2, 7-4 = B3 + C3
test('thắng 11–0: mỗi VĐV đội thắng +11, mỗi VĐV đội thua −11', () => {
  const diem = diemCua({ 'DT-G7-1': done(11, 0) });
  assert.deepEqual(['vdv-a01', 'vdv-d01', 'vdv-b01', 'vdv-c01'].map(playerId => diem[playerId].diem), [11, 11, -11, -11]);
  assert.deepEqual([diem['vdv-a01'].soTran, diem['vdv-a01'].thang, diem['vdv-a01'].thua], [1, 1, 0]);
  assert.deepEqual([diem['vdv-b01'].thang, diem['vdv-b01'].thua], [0, 1]);
  assert.equal(Object.keys(diem).length, 4);
});

test('thắng 11–9: ±2; đội 2 thắng thì cộng cho đội 2', () => {
  const diem = diemCua({ 'DT-G7-2': done(9, 11) }); // 7-3 gặp 7-4
  assert.deepEqual(['vdv-b02', 'vdv-c02', 'vdv-b03', 'vdv-c03'].map(playerId => diem[playerId].diem), [-2, -2, 2, 2]);
});

test('trận xử thua vẫn tính theo tỷ số đã ghi', () => {
  const diem = diemCua({ 'DT-G7-1': forfeitScore(matchOf('DT-G7-1'), null, 1, 'absent', t.format) });
  assert.deepEqual([diem['vdv-a01'].diem, diem['vdv-b01'].diem], [-11, 11]);
  assert.equal(diem['vdv-a01'].lichSu[0].isForfeit, true);
});

test('trận chưa kết thúc, hòa, hay chưa đủ đội thì không tính', () => {
  const diem = diemCua({
    'DT-G7-1': { s1: 11, s2: 3, status: 'live' },
    'DT-G7-2': done(10, 10),
    'DT-SF1': done(11, 0), // chưa có nhất bảng nên bán kết chưa đủ đội
  });
  assert.deepEqual(diem, {});
});

test('trận không phải đôi (cặp thiếu người) thì không tính', () => {
  const thieuNguoi = buildTtpm16(FAKE_META, { 'vdv-a01': entries['vdv-a01'], 'vdv-b01': entries['vdv-b01'], 'vdv-c01': entries['vdv-c01'] }, players);
  assert.deepEqual(playerIdsOfTeam(thieuNguoi, 'DT', '7-1'), ['vdv-a01', null]);
  assert.deepEqual(diemCua({ 'DT-G7-1': done(11, 0) }, thieuNguoi), {});
});

test('cộng dồn qua hai giải, lịch sử ghi đủ giải, trận, đồng đội, đối thủ, tỷ số, ±điểm', () => {
  const dsKetQua = collectMatchResults([
    giaiCua('giai-1', { 'DT-G7-1': done(11, 0) }),
    giaiCua('giai-2', { 'DT-G7-1': done(8, 11), 'DT-G7-3': done(11, 6) }),
  ]);
  const diem = tinhDiemClb(dsKetQua);
  assert.equal(diem['vdv-a01'].diem, 11 - 3 + 5);
  assert.deepEqual([diem['vdv-a01'].soTran, diem['vdv-a01'].thang, diem['vdv-a01'].thua], [3, 2, 1]);
  assert.deepEqual(diem['vdv-a01'].lichSu[1], {
    tournamentId: 'giai-2', tournamentName: 'Giải giai-2', tournamentDate: '2026-12-29',
    eventId: 'DT', eventName: 'Đôi tự do', matchId: 'DT-G7-1', matchLabel: 'Bảng 7', round: 1,
    partnerId: 'vdv-d01', opponentIds: ['vdv-b01', 'vdv-c01'],
    scoreFor: 8, scoreAgainst: 11, isWin: false, isForfeit: false, delta: -3,
  });
  assert.deepEqual(diem['vdv-a01'].lichSu.map(entry => entry.tournamentId), ['giai-1', 'giai-2', 'giai-2']);
});

test('thiếu view thì tự dựng từ scores', () => {
  const dsKetQua = collectMatchResults([{ id: 'giai-1', t, scores: { 'DT-G8-1': done(11, 4) } }]);
  assert.deepEqual([dsKetQua.length, dsKetQua[0].tournamentName, dsKetQua[0].team1Players], [1, FAKE_META.name, ['vdv-a02', 'vdv-d02']]);
});

test('xếp hạng: điểm giảm dần, bằng điểm đồng hạng, lấy tên phòng từ players', () => {
  const diem = diemCua({ 'DT-G7-1': done(11, 0), 'DT-G7-2': done(11, 9) });
  const bangXepHang = xepHangClb(diem, players);
  assert.deepEqual(bangXepHang.map(dong => [dong.hang, dong.playerId, dong.diem]), [
    [1, 'vdv-a01', 11], [1, 'vdv-d01', 11], [3, 'vdv-b02', 2], [3, 'vdv-c02', 2],
    [5, 'vdv-b03', -2], [5, 'vdv-c03', -2], [7, 'vdv-b01', -11], [7, 'vdv-c01', -11],
  ]);
  assert.deepEqual([bangXepHang[0].name, bangXepHang[0].unit], ['VĐV A01', 'Phòng thử']);
  assert.equal(xepHangClb(diem, players, { shouldIncludeUnplayed: true }).length, 32);
  assert.deepEqual(xepHangClb({}, {}), []);
});

test('giải cũ: tổng điểm CLB của mọi VĐV bằng 0 (mỗi trận cộng trừ cân nhau)', () => {
  const legacyT = JSON.parse(readFileSync(new URL('../public/data/tournament.json', import.meta.url), 'utf8'));
  const raw = JSON.parse(readFileSync(new URL('./fixtures/scores-md.json', import.meta.url), 'utf8').replace(/^﻿/, ''));
  const scores = Object.fromEntries(Object.entries(raw).map(([id, [s1, s2]]) => [id, done(s1, s2)]));
  const legacy = mapLegacyTournament(legacyT);
  const dsKetQua = collectMatchResults([{ id: legacy.id, name: legacy.meta.name, t: legacy.t, scores }]);
  const diem = tinhDiemClb(dsKetQua);
  assert.equal(dsKetQua.length, Object.keys(raw).length);
  assert.equal(Object.values(diem).reduce((tong, tongHop) => tong + tongHop.diem, 0), 0);
  assert.equal(Object.values(diem).reduce((tong, tongHop) => tong + tongHop.soTran, 0), dsKetQua.length * 4);
});
