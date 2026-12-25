import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTtpm16, groupEntriesBySlot, compareTournaments, TTPM16_FORMAT,
} from '../public/js/tournament-builder.js';
import { nameOf } from '../public/js/engine.js';
import { FAKE_META, buildFakeRoster } from './fixtures/fake-ttpm.mjs';

const { entries, players } = buildFakeRoster();
const t = buildTtpm16(FAKE_META, entries, players);
const byId = Object.fromEntries(t.matches.map(match => [match.id, match]));

// Bảng ô bốc thăm theo spec §3, viết lại độc lập với code để đối chiếu
const SPEC_TABLE = {
  '7-1': ['A1', 'D1'], '7-2': ['B1', 'C1'], '7-3': ['B2', 'C2'], '7-4': ['B3', 'C3'],
  '8-1': ['A2', 'D2'], '8-2': ['B4', 'C4'], '8-3': ['B5', 'C5'], '8-4': ['B6', 'C6'],
  '9-1': ['A3', 'D3'], '9-2': ['B7', 'C7'], '9-3': ['B8', 'C8'], '9-4': ['B9', 'C9'],
  '10-1': ['B10', 'C10'], '10-2': ['B11', 'C11'], '10-3': ['B12', 'C12'], '10-4': ['B13', 'C13'],
};
const labelToId = label => `vdv-${label[0].toLowerCase()}${label.slice(1).padStart(2, '0')}`;
const labelToName = label => `VĐV ${label[0]}${label.slice(1).padStart(2, '0')}`;

test('16 cặp, 4 bảng 7/8/9/10, 27 trận không trùng mã', () => {
  const [ev] = t.events;
  assert.equal(t.events.length, 1);
  assert.equal(ev.id, 'DT');
  assert.equal(Object.keys(ev.teams).length, 16);
  assert.deepEqual(Object.keys(ev.groups), ['7', '8', '9', '10']);
  assert.deepEqual(ev.groups['10'], ['10-1', '10-2', '10-3', '10-4']);
  assert.equal(t.matches.length, 27);
  assert.equal(new Set(t.matches.map(match => match.id)).size, 27);
  const expectedIds = ['7', '8', '9', '10'].flatMap(group => [1, 2, 3, 4, 5, 6].map(round => `DT-G${group}-${round}`)).concat(['DT-SF1', 'DT-SF2', 'DT-F']);
  assert.deepEqual([...t.matches.map(match => match.id)].sort(), expectedIds.sort());
});

test('ô bốc thăm → cặp, bảng, mã đội đúng bảng spec', () => {
  for (const [code, labels] of Object.entries(SPEC_TABLE)) {
    assert.deepEqual(t.teamPlayers.DT[code], labels.map(labelToId), code);
    assert.deepEqual(t.events[0].teams[code], labels.map(labelToName), code);
    assert.ok(t.events[0].groups[code.split('-')[0]].includes(code), code);
  }
  assert.equal(nameOf(t, 'DT', '7-1'), 'VĐV A01 - VĐV D01');
});

test('lịch vòng bảng: 6 lượt, giờ và sân trùng số bảng', () => {
  const pairs = [[1, 2], [3, 4], [1, 3], [2, 4], [1, 4], [2, 3]];
  for (const group of ['7', '8', '9', '10']) {
    pairs.forEach(([first, second], index) => {
      const match = byId[`DT-G${group}-${index + 1}`];
      assert.deepEqual([match.stage, match.group, match.round, match.court, match.t1, match.t2, match.label],
        ['G', group, index + 1, Number(group), `${group}-${first}`, `${group}-${second}`, `Bảng ${group}`]);
    });
  }
  assert.deepEqual(t.rounds, { 1: '16:05', 2: '16:20', 3: '16:35', 4: '16:50', 5: '17:05', 6: '17:20', 7: '17:40', 8: '18:05' });
  assert.deepEqual(t.courtNames, { 7: 'Sân 7', 8: 'Sân 8', 9: 'Sân 9', 10: 'Sân 10' });
  for (const match of t.matches) assert.ok(t.rounds[match.round] && t.courtNames[match.court], match.id);
});

test('không trùng sân trong lượt; mỗi đội đánh 3 trận bảng, không 2 trận cùng lượt', () => {
  const dsLuotSan = new Set(t.matches.map(match => `${match.round}-${match.court}`));
  assert.equal(dsLuotSan.size, 27);
  const soTranTheoDoi = {};
  const doiTheoLuot = new Map();
  for (const match of t.matches.filter(item => item.stage === 'G')) {
    const dsDoiTrongLuot = doiTheoLuot.get(match.round) ?? new Set();
    for (const code of [match.t1, match.t2]) {
      soTranTheoDoi[code] = (soTranTheoDoi[code] ?? 0) + 1;
      assert.ok(!dsDoiTrongLuot.has(code), `${code} trùng lượt ${match.round}`);
      dsDoiTrongLuot.add(code);
    }
    doiTheoLuot.set(match.round, dsDoiTrongLuot);
  }
  assert.ok(Object.values(soTranTheoDoi).every(count => count === 3));
  assert.equal(Object.keys(soTranTheoDoi).length, 16);
});

test('bán kết, chung kết: nguồn, lượt, sân, nhãn', () => {
  assert.deepEqual([byId['DT-SF1'].round, byId['DT-SF1'].court, byId['DT-SF1'].src1, byId['DT-SF1'].src2, byId['DT-SF1'].label],
    [7, 7, { group: '7', rank: 1 }, { group: '10', rank: 1 }, 'Bán kết 1']);
  assert.deepEqual([byId['DT-SF2'].round, byId['DT-SF2'].court, byId['DT-SF2'].src1, byId['DT-SF2'].src2],
    [7, 8, { group: '8', rank: 1 }, { group: '9', rank: 1 }]);
  assert.deepEqual([byId['DT-F'].stage, byId['DT-F'].round, byId['DT-F'].court, byId['DT-F'].src1, byId['DT-F'].src2],
    ['F', 8, 7, { winner: 'DT-SF1' }, { winner: 'DT-SF2' }]);
});

test('meta và thể thức được chép vào t', () => {
  assert.deepEqual([t.title, t.date, t.dateText, t.venue, t.hours, t.courts],
    [FAKE_META.name, FAKE_META.date, FAKE_META.dateText, FAKE_META.venue, FAKE_META.hours, 4]);
  assert.deepEqual(t.format, { ...TTPM16_FORMAT });
  assert.deepEqual([t.format.groupWinMargin, t.format.knockoutWinMargin, t.format.forfeitTargetKnockout, t.format.advancePerGroup, t.format.headToHead],
    [1, 2, 11, 1, true]);
});

test('chưa bốc thăm: vẫn đủ 27 trận, tên đội là nhãn ô', () => {
  const empty = buildTtpm16(FAKE_META, {}, {});
  assert.equal(empty.matches.length, 27);
  assert.equal(nameOf(empty, 'DT', '7-1'), 'A1 – D1');
  assert.equal(nameOf(empty, 'DT', '10-4'), 'B13 – C13');
  assert.deepEqual(empty.teamPlayers.DT['7-1'], [null, null]);
});

test('mới có một người trong cặp: hiện tên người đó và nhãn ô còn lại', () => {
  const partial = buildTtpm16(FAKE_META, { 'vdv-a01': { level: 'A', slot: 1 } }, { 'vdv-a01': { name: 'VĐV A01' } });
  assert.deepEqual(partial.events[0].teams['7-1'], ['VĐV A01', 'D1']);
  assert.deepEqual(partial.teamPlayers.DT['7-1'], ['vdv-a01', null]);
});

test('ô trùng hoặc không hợp lệ: bỏ qua ô sai, ô trùng lấy mã đứng trước', () => {
  const messy = {
    'vdv-x2': { level: 'B', slot: 1 }, 'vdv-x1': { level: 'B', slot: 1 },
    'vdv-x3': { level: 'B', slot: 14 }, 'vdv-x4': { level: 'E', slot: 1 }, 'vdv-x5': { level: 'C', slot: null },
  };
  assert.deepEqual(groupEntriesBySlot(messy), { B1: ['vdv-x1', 'vdv-x2'] });
  assert.deepEqual(buildTtpm16(FAKE_META, messy, {}).teamPlayers.DT['7-2'], ['vdv-x1', null]);
});

test('thứ tự danh sách giải: order lớn trước, rồi ngày gần hơn', () => {
  const dsGiai = [{ id: 'cu', order: 0, date: '2026-10-04' }, { id: 'moi', order: 1, date: '2026-12-29' }, { id: 'cung-order', order: 1, date: '2027-01-10' }];
  assert.deepEqual(dsGiai.sort(compareTournaments).map(giai => giai.id), ['cung-order', 'moi', 'cu']);
});
