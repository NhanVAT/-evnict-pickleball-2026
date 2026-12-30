import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildView, computeGroup, forfeitScore, formatOf, scoringRuleOf, DEFAULT_FORMAT,
} from '../public/js/engine.js';
import { buildTtpm16 } from '../public/js/tournament-builder.js';
import { FAKE_META, buildFakeRoster, done } from './fixtures/fake-ttpm.mjs';

const { entries, players } = buildFakeRoster();
const t = buildTtpm16(FAKE_META, entries, players);
const withFormat = override => ({ ...t, format: { ...t.format, ...override } });
// Lượt 1…6 của bảng: 1–2, 3–4, 1–3, 2–4, 1–4, 2–3
const groupScores = (group, dsTySo) => Object.fromEntries(dsTySo.map((tySo, index) => [`DT-G${group}-${index + 1}`, done(...tySo)]));
const rankedCodes = groupResult => groupResult.rows.map(row => row.code);

test('không có format thì dùng mặc định của giải cũ', () => {
  assert.deepEqual(formatOf({}), { ...DEFAULT_FORMAT });
  assert.deepEqual(scoringRuleOf(undefined, 'G'), { target: 11, winMargin: 2, forfeitTarget: 11 });
  assert.deepEqual(scoringRuleOf(undefined, 'QF'), { target: 15, winMargin: 2, forfeitTarget: 15 });
});

test('ttpm16: xử thua 0–11 cả vòng bảng lẫn loại trực tiếp', () => {
  const sf = t.matches.find(match => match.id === 'DT-SF1');
  const groupMatch = t.matches.find(match => match.id === 'DT-G7-1');
  assert.deepEqual(forfeitScore(sf, null, 1, 'absent', t.format), { s1: 0, s2: 11, status: 'done', forfeit: { loser: 1, reason: 'absent' } });
  assert.deepEqual(forfeitScore(groupMatch, null, 2, 'absent', t.format).s1, 11);
  // Giải cũ không truyền format: loại trực tiếp vẫn 0–15
  assert.equal(forfeitScore(sf, null, 1, 'absent').s2, 15);
});

test('ttpm16: bỏ cuộc ở vòng bảng chỉ cần hơn 1 điểm, ở bán kết phải hơn 2', () => {
  const groupMatch = t.matches.find(match => match.id === 'DT-G7-1');
  const sf = t.matches.find(match => match.id === 'DT-SF1');
  assert.deepEqual(forfeitScore(groupMatch, { s1: 10, s2: 10 }, 2, 'retired', t.format), { s1: 11, s2: 10, status: 'done', forfeit: { loser: 2, reason: 'retired' } });
  assert.equal(forfeitScore(sf, { s1: 10, s2: 10 }, 2, 'retired', t.format).s1, 12);
});

test('đối đầu: đúng 2 đội bằng số trận thắng thì đội thắng đối đầu xếp trên dù hiệu số kém', () => {
  // 7-2 thắng 7-1; 7-1 thắng đậm 7-3, 7-4 nên hiệu số cao hơn
  const scores = groupScores('7', [[9, 11], [5, 11], [11, 0], [11, 9], [11, 0], [9, 11]]);
  const withHeadToHead = computeGroup(t, 'DT', '7', scores);
  assert.deepEqual(rankedCodes(withHeadToHead).slice(0, 2), ['7-2', '7-1']);
  assert.ok(withHeadToHead.rows[1].diff > withHeadToHead.rows[0].diff);
  assert.equal(withHeadToHead.needsTiebreak, false);
  // 7-3 và 7-4 cùng 1 trận thắng, 7-4 thắng đối đầu
  assert.deepEqual(rankedCodes(withHeadToHead).slice(2), ['7-4', '7-3']);

  const withoutHeadToHead = computeGroup(withFormat({ headToHead: false }), 'DT', '7', scores);
  assert.deepEqual(rankedCodes(withoutHeadToHead).slice(0, 2), ['7-1', '7-2']);
});

test('đối đầu: 3 đội bằng số trận thắng thì bỏ đối đầu, xét hiệu số rồi điểm ghi được', () => {
  // Vòng tròn 7-1 > 7-2 > 7-3 > 7-1, cả ba thắng 7-4
  const scores = groupScores('7', [[11, 9], [11, 0], [8, 11], [11, 0], [11, 0], [11, 5]]);
  const groupResult = computeGroup(t, 'DT', '7', scores);
  assert.deepEqual(groupResult.rows.map(row => [row.code, row.won, row.diff]), [['7-2', 2, 15], ['7-1', 2, 10], ['7-3', 2, 8], ['7-4', 0, -33]]);
  assert.equal(groupResult.needsTiebreak, false);
});

test('nhất, nhì đi tiếp: ba đội hòa hoàn toàn ở hạng 2–4 phải chờ BTC xử; nếu chỉ nhất đi tiếp thì không', () => {
  // 7-1 thắng cả 3; 7-2 > 7-3 > 7-4 > 7-2 cùng tỷ số 11–5 → ba đội bằng mọi chỉ số
  const scores = groupScores('7', [[11, 0], [11, 5], [11, 0], [5, 11], [11, 0], [11, 5]]);
  const groupResult = computeGroup(t, 'DT', '7', scores);
  assert.equal(groupResult.rows[0].code, '7-1');
  assert.deepEqual(groupResult.rows.slice(1).map(row => [row.diff, row.pf]), [[-11, 16], [-11, 16], [-11, 16]]);
  assert.equal(groupResult.needsTiebreak, true);
  assert.equal(groupResult.pointsTie, true);
  // Cùng tỷ số nhưng chỉ nhất bảng đi tiếp (thể thức trước 30/12/2026) thì hạng 2–4 không quyết định gì
  const oneAdvance = computeGroup(withFormat({ advancePerGroup: 1 }), 'DT', '7', scores);
  assert.equal(oneAdvance.needsTiebreak, false);
});

test('hòa hoàn toàn ở ngôi nhất: chờ BTC; thứ tự BTC chốt vẫn áp dụng', () => {
  // 7-1 > 7-2 > 7-3 > 7-1 cùng 11–5, cả ba thắng 7-4 cùng 11–0
  const scores = groupScores('7', [[11, 5], [11, 0], [5, 11], [11, 0], [11, 0], [11, 5]]);
  const groupResult = computeGroup(t, 'DT', '7', scores);
  assert.equal(groupResult.needsTiebreak, true);
  const view = buildView(t, scores);
  assert.equal(view.byId['DT-QF1'].team1, null);
  assert.equal(view.byId['DT-QF1'].hint1, 'Nhất bảng 7');
  assert.equal(view.byId['DT-QF2'].hint2, 'Nhì bảng 7');
  const overridden = computeGroup(t, 'DT', '7', scores, ['7-3', '7-2', '7-1', '7-4']);
  assert.deepEqual([overridden.overridden, overridden.needsTiebreak, overridden.rows[0].code], [true, false, '7-3']);
});

test('nhất, nhì bảng điền vào tứ kết chéo, thắng tứ kết vào bán kết, thắng bán kết vào chung kết', () => {
  // 1–2, 3–4, 1–3, 2–4, 1–4, 2–3 đều đội đứng trước thắng → mỗi bảng xếp hạng đúng thứ tự số 1, 2, 3, 4
  const scores = Object.assign({}, ...['7', '8', '9', '10'].map(group => groupScores(group, Array(6).fill([11, 3]))));
  let view = buildView(t, scores);
  const doiCuaTran = id => [view.byId[id].team1, view.byId[id].team2];
  assert.deepEqual(['DT-QF1', 'DT-QF2', 'DT-QF3', 'DT-QF4'].map(doiCuaTran),
    [['7-1', '8-2'], ['8-1', '7-2'], ['9-1', '10-2'], ['10-1', '9-2']]);
  assert.deepEqual(doiCuaTran('DT-SF1'), [null, null]);
  Object.assign(scores, { 'DT-QF1': done(11, 9), 'DT-QF2': done(8, 11), 'DT-QF3': done(11, 5), 'DT-QF4': done(13, 11) });
  view = buildView(t, scores);
  assert.deepEqual([doiCuaTran('DT-SF1'), doiCuaTran('DT-SF2')], [['7-1', '9-1'], ['7-2', '10-1']]);
  Object.assign(scores, { 'DT-SF1': done(9, 11), 'DT-SF2': done(13, 11), 'DT-F': done(11, 7) });
  view = buildView(t, scores);
  assert.deepEqual(doiCuaTran('DT-F'), ['9-1', '7-2']);
  assert.deepEqual(view.podium.DT, { champion: '9-1', runnerUp: '7-2', thirds: ['7-1', '10-1'] });
});
