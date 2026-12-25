// Tính bảng xếp hạng, nhánh đấu và kết quả chung cuộc từ dữ liệu cố định + tỷ số.
// Module thuần: không đụng DOM, chạy được cả trong Node để test.

const RANK_WORD = { 1: 'Nhất', 2: 'Nhì' };

const eventOf = (t, id) => t.events.find(e => e.id === id);

export function nameOf(t, eventId, code) {
  const p = eventOf(t, eventId)?.teams[code];
  return p ? p.join(' - ') : code;
}

// 1 hoặc 2 nếu trận đã kết thúc với tỷ số hợp lệ, ngược lại 0
function winnerSide(score) {
  if (!score || score.status !== 'done' || score.s1 === score.s2) return 0;
  return score.s1 > score.s2 ? 1 : 2;
}

// Thể thức mặc định = đúng hành vi giải EVNICT 2026 (tournament.json không có `format`),
// để giải cũ giữ nguyên kết quả. Giải mới (vd ttpm16) ghi đè từng khoá trong `t.format`.
export const DEFAULT_FORMAT = Object.freeze({
  groupTarget: 11, groupWinMargin: 2,
  knockoutTarget: 15, knockoutWinMargin: 2,
  forfeitTargetGroup: 11, forfeitTargetKnockout: 15,
  advancePerGroup: 2, headToHead: false,
});

export const formatOf = t => ({ ...DEFAULT_FORMAT, ...(t?.format ?? {}) });

// Luật ghi điểm của một vòng: chạm bao nhiêu, cách biệt tối thiểu, tỷ số xử thua vắng mặt
export function scoringRuleOf(format, stage) {
  const merged = { ...DEFAULT_FORMAT, ...(format ?? {}) };
  const isGroupStage = stage === 'G';
  return {
    target: isGroupStage ? merged.groupTarget : merged.knockoutTarget,
    winMargin: isGroupStage ? merged.groupWinMargin : merged.knockoutWinMargin,
    forfeitTarget: isGroupStage ? merged.forfeitTargetGroup : merged.forfeitTargetKnockout,
  };
}

// Điều lệ III.4: vắng mặt/đến muộn → 0-11 (vòng bảng) hoặc 0-15 (loại trực tiếp);
// bỏ cuộc giữa chừng → đội bỏ cuộc giữ điểm, đội kia được đủ điểm thắng (vẫn phải hơn cách biệt tối thiểu).
// Tỷ số này tính vào hiệu số như trận thường. `format` (tuỳ chọn) đổi điểm xử thua theo thể thức giải.
export function forfeitScore(m, current, loser, reason, format) {
  const rule = scoringRuleOf(format, m.stage);
  const lose = reason === 'retired' ? current?.[`s${loser}`] ?? 0 : 0;
  const win = Math.max(rule.forfeitTarget, lose + rule.winMargin);
  const forfeit = { loser, reason };
  return loser === 1 ? { s1: lose, s2: win, status: 'done', forfeit } : { s1: win, s2: lose, status: 'done', forfeit };
}

const compare = (x, y) => y.pts - x.pts || y.diff - x.diff || y.pf - x.pf;

// Đội thắng trong trận đối đầu trực tiếp giữa hai mã đội (null nếu chưa có kết quả)
function headToHeadWinner(matches, scores, codeX, codeY) {
  const match = matches.find(groupMatch => (groupMatch.t1 === codeX && groupMatch.t2 === codeY) || (groupMatch.t1 === codeY && groupMatch.t2 === codeX));
  const side = match ? winnerSide(scores[match.id]) : 0;
  if (!side) return null;
  return side === 1 ? match.t1 : match.t2;
}

// So sánh xếp hạng bảng: thắng → (đối đầu, chỉ khi đúng 2 đội bằng số trận thắng) → hiệu số → điểm ghi được.
// 3 đội trở lên bằng nhau thì bỏ đối đầu vì có thể vòng tròn (A>B>C>A), không phân định được.
function makeRankCompare(rows, matches, scores, isHeadToHeadOn) {
  if (!isHeadToHeadOn) return compare;
  const teamCountByPoints = new Map();
  for (const row of rows) teamCountByPoints.set(row.pts, (teamCountByPoints.get(row.pts) ?? 0) + 1);
  return (x, y) => {
    if (x.pts !== y.pts) return y.pts - x.pts;
    if (teamCountByPoints.get(x.pts) === 2) {
      const winnerCode = headToHeadWinner(matches, scores, x.code, y.code);
      if (winnerCode) return winnerCode === x.code ? -1 : 1;
    }
    return compare(x, y);
  };
}

export function computeGroup(t, eventId, group, scores, override) {
  const format = formatOf(t);
  const codes = eventOf(t, eventId).groups[group];
  const rows = codes.map(code => ({ code, played: 0, won: 0, lost: 0, pts: 0, pf: 0, pa: 0, diff: 0 }));
  const byCode = Object.fromEntries(rows.map(r => [r.code, r]));
  const matches = t.matches.filter(m => m.event === eventId && m.stage === 'G' && m.group === group);

  let remaining = 0;
  for (const m of matches) {
    const s = scores[m.id];
    const w = winnerSide(s);
    if (!w) { remaining++; continue; }
    const a = byCode[m.t1], b = byCode[m.t2];
    a.played++; b.played++;
    a.pf += s.s1; a.pa += s.s2;
    b.pf += s.s2; b.pa += s.s1;
    const [win, lose] = w === 1 ? [a, b] : [b, a];
    win.won++; win.pts += 3; lose.lost++;
  }
  for (const r of rows) r.diff = r.pf - r.pa;

  const done = remaining === 0;
  const rankCompare = makeRankCompare(rows, matches, scores, format.headToHead);
  let sorted = [...rows].sort(rankCompare); // sort ổn định: hòa thì giữ thứ tự mã vị trí
  // Chỉ các ranh giới quyết định vé đi tiếp mới cần phân định (giải cũ: nhất/nhì và nhì/ba)
  const boundaries = Array.from({ length: format.advancePerGroup }, (_, index) => index + 1).filter(i => i < sorted.length);
  const pointsTie = done && boundaries.some(i => sorted[i - 1].pts === sorted[i].pts);
  const fullTie = done && boundaries.some(i => rankCompare(sorted[i - 1], sorted[i]) === 0);

  const overridden = Array.isArray(override) && override.length === codes.length
    && codes.every(c => override.includes(c));
  // Thứ tự BTC chốt chỉ phân định các đội bằng điểm (Điều lệ III.3), không vượt qua điểm:
  // nếu sau đó sửa tỷ số làm điểm thay đổi thì điểm vẫn quyết định trước.
  if (overridden) sorted = [...rows].sort((x, y) => y.pts - x.pts || override.indexOf(x.code) - override.indexOf(y.code));
  sorted.forEach((r, i) => { r.rank = i + 1; });

  return {
    group, rows: sorted, done, remaining, total: matches.length,
    pointsTie, needsTiebreak: fullTie && !overridden, overridden,
  };
}

function resolveSide(src, fixed, eventStandings, resolved) {
  if (fixed) return { code: fixed, hint: '' };
  if (src.group) {
    const g = eventStandings[src.group];
    const hint = `${RANK_WORD[src.rank]} bảng ${src.group}`;
    if (!g.done || g.needsTiebreak) return { code: null, hint };
    return { code: g.rows[src.rank - 1].code, hint };
  }
  const prev = resolved[src.winner];
  return { code: prev.winnerCode, hint: `Thắng ${prev.label}` };
}

export function buildView(t, scores = {}, overrides = {}) {
  const standings = {};
  for (const ev of t.events) {
    standings[ev.id] = {};
    for (const g of Object.keys(ev.groups)) {
      standings[ev.id][g] = computeGroup(t, ev.id, g, scores, overrides?.[ev.id]?.[g]);
    }
  }

  const byId = {};
  const matches = t.matches.map(m => {
    const s1 = resolveSide(m.src1, m.t1, standings[m.event], byId);
    const s2 = resolveSide(m.src2, m.t2, standings[m.event], byId);
    const ready = Boolean(s1.code && s2.code);
    const score = ready ? scores[m.id] ?? null : null;
    const winner = ready ? winnerSide(score) : 0;
    const r = {
      ...m,
      team1: s1.code, team2: s2.code, hint1: s1.hint, hint2: s2.hint,
      score,
      status: score ? (score.status === 'done' ? 'done' : 'live') : 'pending',
      winner,
      winnerCode: winner === 1 ? s1.code : winner === 2 ? s2.code : null,
      loserCode: winner === 1 ? s2.code : winner === 2 ? s1.code : null,
    };
    byId[m.id] = r;
    return r;
  });

  const podium = {};
  for (const ev of t.events) {
    const final = matches.find(m => m.event === ev.id && m.stage === 'F');
    podium[ev.id] = {
      champion: final.winnerCode,
      runnerUp: final.loserCode,
      thirds: matches.filter(m => m.event === ev.id && m.stage === 'SF' && m.loserCode).map(m => m.loserCode),
    };
  }

  return { standings, matches, byId, podium };
}
