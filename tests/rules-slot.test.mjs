import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { levelQuotaOf } from '../public/js/tournament-builder.js';

// Luật Firebase cho entries/$playerId/slot phải cho ghi mọi ô mà levelQuotaOf có thể sinh ra,
// nếu không BTC bốc thăm ô C14–C16 sẽ bị từ chối khi ghi.
const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'));
const slotRule = rules.rules.clb.tournaments.$tournamentId.entries.$playerId.slot['.validate'];

// Chạy biểu thức luật như Firebase: newData.val() là số ô, level lấy từ nút cha
function isSlotAllowed(level, slot) {
  const bieuThuc = slotRule
    .replaceAll("newData.parent().child('level').val()", JSON.stringify(level))
    .replaceAll('newData.isNumber()', String(typeof slot === 'number'))
    .replaceAll('newData.val()', JSON.stringify(slot));
  return new Function(`return (${bieuThuc});`)();
}

const rosterOf = soVdvTheoTrinh => Object.fromEntries(Object.entries(soVdvTheoTrinh)
  .flatMap(([level, soVdv]) => Array.from({ length: soVdv }, (_, index) => [`vdv-${level}${index + 1}`, { level }])));

test('luật slot cho ghi ô lớn nhất của mọi cơ cấu levelQuotaOf sinh ra', () => {
  const dsCoCau = [
    { A: 3, B: 13, C: 13, D: 3 }, { A: 3, B: 12, C: 16, D: 3 }, { A: 3, B: 13, C: 15, D: 3 },
    { A: 3, B: 14, C: 14, D: 3 }, { A: 3, B: 20, C: 25, D: 3 },
    { A: 5, B: 11, C: 13, D: 5 }, { A: 9, B: 9, C: 20, D: 9 },
  ];
  for (const coCau of dsCoCau) {
    for (const [level, quota] of Object.entries(levelQuotaOf(rosterOf(coCau)))) {
      assert.ok(isSlotAllowed(level, quota), `${level}${quota} bị luật chặn`);
    }
  }
});

test('luật slot chặn ô vượt giới hạn từng trình, số 0, số lẻ thập phân và chuỗi', () => {
  assert.equal(isSlotAllowed('A', 6), false);
  assert.equal(isSlotAllowed('D', 6), false);
  assert.equal(isSlotAllowed('D', 5), true);
  assert.equal(isSlotAllowed('B', 15), false);
  assert.equal(isSlotAllowed('C', 17), false);
  assert.equal(isSlotAllowed('C', 0), false);
  assert.equal(isSlotAllowed('B', 2.5), false);
  assert.equal(isSlotAllowed('C', '3'), false);
  assert.equal(isSlotAllowed('C', 16), true);
});
