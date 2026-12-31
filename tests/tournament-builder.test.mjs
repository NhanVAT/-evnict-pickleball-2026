import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTtpm16, groupEntriesBySlot, compareTournaments, TTPM16_FORMAT, levelQuotaOf, teamSlotsOf,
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

test('16 cặp, 4 bảng 7/8/9/10, 31 trận không trùng mã', () => {
  const [ev] = t.events;
  assert.equal(t.events.length, 1);
  assert.equal(ev.id, 'DT');
  assert.equal(Object.keys(ev.teams).length, 16);
  assert.deepEqual(Object.keys(ev.groups), ['7', '8', '9', '10']);
  assert.deepEqual(ev.groups['10'], ['10-1', '10-2', '10-3', '10-4']);
  assert.equal(t.matches.length, 31);
  assert.equal(new Set(t.matches.map(match => match.id)).size, 31);
  const expectedIds = ['7', '8', '9', '10'].flatMap(group => [1, 2, 3, 4, 5, 6].map(round => `DT-G${group}-${round}`)).concat(['DT-QF1', 'DT-QF2', 'DT-QF3', 'DT-QF4', 'DT-SF1', 'DT-SF2', 'DT-F']);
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
  assert.deepEqual(t.rounds, { 1: '16:05', 2: '16:20', 3: '16:35', 4: '16:50', 5: '17:05', 6: '17:20', 7: '17:40', 8: '18:05', 9: '18:30' });
  assert.deepEqual(t.courtNames, { 7: 'Sân 7', 8: 'Sân 8', 9: 'Sân 9', 10: 'Sân 10' });
  for (const match of t.matches) assert.ok(t.rounds[match.round] && t.courtNames[match.court], match.id);
});

test('không trùng sân trong lượt; mỗi đội đánh 3 trận bảng, không 2 trận cùng lượt', () => {
  const dsLuotSan = new Set(t.matches.map(match => `${match.round}-${match.court}`));
  assert.equal(dsLuotSan.size, 31);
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

test('tứ kết chéo nhất – nhì 7↔8, 9↔10 trên 4 sân; bán kết TK1–TK2, TK3–TK4 trộn bảng 7, 8 với 9, 10; chung kết', () => {
  const nguonTran = id => [byId[id].stage, byId[id].round, byId[id].court, byId[id].src1, byId[id].src2];
  assert.deepEqual(nguonTran('DT-QF1'), ['QF', 7, 7, { group: '7', rank: 1 }, { group: '8', rank: 2 }]);
  assert.deepEqual(nguonTran('DT-QF2'), ['QF', 7, 8, { group: '10', rank: 1 }, { group: '9', rank: 2 }]);
  assert.deepEqual(nguonTran('DT-QF3'), ['QF', 7, 9, { group: '9', rank: 1 }, { group: '10', rank: 2 }]);
  assert.deepEqual(nguonTran('DT-QF4'), ['QF', 7, 10, { group: '8', rank: 1 }, { group: '7', rank: 2 }]);
  assert.equal(byId['DT-QF1'].label, 'Tứ kết 1');
  assert.deepEqual(nguonTran('DT-SF1'), ['SF', 8, 7, { winner: 'DT-QF1' }, { winner: 'DT-QF2' }]);
  assert.deepEqual(nguonTran('DT-SF2'), ['SF', 8, 8, { winner: 'DT-QF3' }, { winner: 'DT-QF4' }]);
  assert.deepEqual(nguonTran('DT-F'), ['F', 9, 7, { winner: 'DT-SF1' }, { winner: 'DT-SF2' }]);
  // Mỗi bán kết gồm đủ 4 bảng, nên hai cặp cùng bảng chỉ có thể gặp lại ở chung kết
  for (const [tranTren, tranDuoi] of [['DT-QF1', 'DT-QF2'], ['DT-QF3', 'DT-QF4']]) {
    const bangTheoNhanh = [tranTren, tranDuoi].flatMap(id => [byId[id].src1.group, byId[id].src2.group]);
    assert.deepEqual(new Set(bangTheoNhanh), new Set(['7', '8', '9', '10']), `${tranTren} + ${tranDuoi}`);
  }
});

test('meta và thể thức được chép vào t', () => {
  assert.deepEqual([t.title, t.date, t.dateText, t.venue, t.hours, t.courts],
    [FAKE_META.name, FAKE_META.date, FAKE_META.dateText, FAKE_META.venue, FAKE_META.hours, 4]);
  assert.deepEqual(t.format, { ...TTPM16_FORMAT });
  assert.deepEqual([t.format.groupWinMargin, t.format.knockoutWinMargin, t.format.forfeitTargetKnockout, t.format.advancePerGroup, t.format.headToHead],
    [1, 2, 11, 2, true]);
});

test('chưa bốc thăm: vẫn đủ 31 trận, tên đội là nhãn ô', () => {
  const empty = buildTtpm16(FAKE_META, {}, {});
  assert.equal(empty.matches.length, 31);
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

// Danh sách VĐV giả theo số người mỗi trình, ai cũng đã bốc đúng ô số thứ tự của mình
function buildRosterByCount(soVdvTheoTrinh) {
  const entries = {};
  const players = {};
  for (const [level, soVdv] of Object.entries(soVdvTheoTrinh)) {
    for (let slot = 1; slot <= soVdv; slot++) {
      const label = `${level}${slot}`;
      entries[labelToId(label)] = { level, slot };
      players[labelToId(label)] = { name: labelToName(label) };
    }
  }
  return { entries, players };
}

test('số ô theo số VĐV: thiếu B thì C dư thành cặp C–C, tối đa 2 cặp, Bảng 10 có 4–5 cặp', () => {
  const quotaOf = soVdvTheoTrinh => levelQuotaOf(buildRosterByCount(soVdvTheoTrinh).entries);
  assert.deepEqual(quotaOf({ A: 3, B: 13, C: 13, D: 3 }), { A: 3, B: 13, C: 13, D: 3 });
  assert.deepEqual(quotaOf({ A: 3, B: 12, C: 16, D: 3 }), { A: 3, B: 12, C: 16, D: 3 });
  assert.deepEqual(quotaOf({ A: 3, B: 13, C: 15, D: 3 }), { A: 3, B: 13, C: 15, D: 3 });
  // 33 người hiện tại: ô C16 còn trống chờ người thứ 34
  assert.deepEqual(quotaOf({ A: 3, B: 12, C: 15, D: 3 }), { A: 3, B: 12, C: 16, D: 3 });
  assert.deepEqual(quotaOf({ A: 3, B: 14, C: 14, D: 3 }), { A: 3, B: 14, C: 14, D: 3 });
  // Quá 2 cặp C–C hoặc quá 5 cặp Bảng 10 thì không thêm ô, người thừa hiện dư
  assert.deepEqual(quotaOf({ A: 3, B: 12, C: 19, D: 3 }), { A: 3, B: 12, C: 16, D: 3 });
  assert.deepEqual(quotaOf({ A: 3, B: 16, C: 16, D: 3 }), { A: 3, B: 14, C: 14, D: 3 });
  assert.deepEqual(levelQuotaOf({}), { A: 3, B: 13, C: 13, D: 3 });
});

test('số ô theo số VĐV: A, D có 4–5 người thì thêm cặp A–D, Bảng 10 vẫn 4–5 cặp', () => {
  const quotaOf = soVdvTheoTrinh => levelQuotaOf(buildRosterByCount(soVdvTheoTrinh).entries);
  // Danh sách chốt 30/12/2026
  assert.deepEqual(quotaOf({ A: 5, B: 11, C: 13, D: 5 }), { A: 5, B: 11, C: 13, D: 5 });
  assert.deepEqual(quotaOf({ A: 4, B: 12, C: 14, D: 4 }), { A: 4, B: 12, C: 14, D: 4 });
  // A, D lệch nhau: số cặp theo trình ít người hơn, người thừa hiện dư
  assert.deepEqual(quotaOf({ A: 5, B: 11, C: 13, D: 4 }), { A: 4, B: 11, C: 13, D: 4 });
  // Quá 5 cặp A–D không thêm ô; 2 cặp A–D vào Bảng 10 thì B–C còn chỗ tối đa cho Bảng 10 đủ 5 cặp
  assert.deepEqual(quotaOf({ A: 7, B: 14, C: 14, D: 7 }), { A: 5, B: 12, C: 12, D: 5 });
  assert.deepEqual(quotaOf({ A: 5, B: 9, C: 15, D: 5 }), { A: 5, B: 9, C: 13, D: 5 });
});

test('A5 D5: cặp A–D thứ 4, 5 đứng đầu Bảng 10, tiếp theo B–C rồi C–C', () => {
  const teamSlots = teamSlotsOf({ A: 5, B: 11, C: 13, D: 5 });
  assert.equal(Object.keys(teamSlots).length, 17);
  assert.deepEqual(['10-1', '10-2', '10-3', '10-4', '10-5'].map(code => teamSlots[code]),
    [['A4', 'D4'], ['A5', 'D5'], ['B10', 'C10'], ['B11', 'C11'], ['C12', 'C13']]);
  for (const code of Object.keys(teamSlots).filter(teamCode => !teamCode.startsWith('10-'))) {
    assert.deepEqual(teamSlots[code], SPEC_TABLE[code], code);
  }
  const dsO = Object.values(teamSlots).flat();
  assert.equal(new Set(dsO).size, 34, 'một ô bị dùng hai lần');
});

test('cặp C–C nằm ở Bảng 10, ngay sau cặp B–C cuối cùng', () => {
  const haiCapCC = teamSlotsOf({ A: 3, B: 12, C: 16, D: 3 });
  assert.deepEqual(['10-1', '10-2', '10-3', '10-4', '10-5'].map(code => haiCapCC[code]),
    [['B10', 'C10'], ['B11', 'C11'], ['B12', 'C12'], ['C13', 'C14'], ['C15', 'C16']]);
  const motCapCC = teamSlotsOf({ A: 3, B: 13, C: 15, D: 3 });
  assert.deepEqual(motCapCC['10-5'], ['C14', 'C15']);
  assert.equal(Object.keys(motCapCC).length, 17);
  for (const code of Object.keys(haiCapCC).filter(teamCode => !teamCode.startsWith('10-'))) {
    assert.deepEqual(haiCapCC[code], SPEC_TABLE[code], code);
  }
});

test('17 cặp: Bảng 10 có 5 cặp đánh 10 trận trong 7 lượt, bảng khác nghỉ 1 lượt cho mượn sân', () => {
  const { entries, players } = buildRosterByCount({ A: 3, B: 12, C: 16, D: 3 });
  const giai17 = buildTtpm16(FAKE_META, entries, players);
  const dsTranBang = giai17.matches.filter(match => match.stage === 'G');
  assert.equal(dsTranBang.length, 28);
  assert.deepEqual(giai17.events[0].groups['10'], ['10-1', '10-2', '10-3', '10-4', '10-5']);
  assert.deepEqual(giai17.events[0].teams['10-5'], ['VĐV C15', 'VĐV C16']);
  assert.deepEqual(new Set(dsTranBang.map(match => match.round)), new Set([1, 2, 3, 4, 5, 6, 7]));

  const dsLuotSan = new Set(giai17.matches.map(match => `${match.round}-${match.court}`));
  assert.equal(dsLuotSan.size, giai17.matches.length, 'hai trận trùng sân trong một lượt');
  const soTranTheoDoi = {};
  const doiTheoLuot = new Map();
  for (const match of dsTranBang) {
    const dsDoiTrongLuot = doiTheoLuot.get(match.round) ?? new Set();
    for (const code of [match.t1, match.t2]) {
      soTranTheoDoi[code] = (soTranTheoDoi[code] ?? 0) + 1;
      assert.ok(!dsDoiTrongLuot.has(code), `${code} trùng lượt ${match.round}`);
      dsDoiTrongLuot.add(code);
    }
    doiTheoLuot.set(match.round, dsDoiTrongLuot);
  }
  for (const [code, soTran] of Object.entries(soTranTheoDoi)) assert.equal(soTran, code.startsWith('10-') ? 4 : 3, code);
  // Vòng tròn đủ: mỗi cặp đội trong Bảng 10 gặp nhau đúng một lần
  const dsCapGap = dsTranBang.filter(match => match.group === '10').map(match => [match.t1, match.t2].sort().join('|'));
  assert.equal(new Set(dsCapGap).size, 10);

  const byIdGiai17 = Object.fromEntries(giai17.matches.map(match => [match.id, match]));
  assert.deepEqual([byIdGiai17['DT-QF1'].round, byIdGiai17['DT-SF1'].round, byIdGiai17['DT-SF2'].round, byIdGiai17['DT-F'].round], [8, 9, 9, 10]);
  assert.deepEqual([giai17.rounds[7], giai17.rounds[8], giai17.rounds[9], giai17.rounds[10]], ['17:35', '17:55', '18:20', '18:45']);
  assert.deepEqual(giai17.drawLayout.levelQuota, { A: 3, B: 12, C: 16, D: 3 });
});
