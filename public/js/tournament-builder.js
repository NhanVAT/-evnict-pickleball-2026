// Sinh đối tượng giải `t` (cùng cấu trúc public/data/tournament.json) từ dữ liệu giải trong /clb.
// Module thuần: chạy được trong trình duyệt và Node để test.

export const TTPM16_FORMAT_ID = 'ttpm16';
export const TTPM16_EVENT_ID = 'DT';
export const TTPM16_LEVELS = ['A', 'B', 'C', 'D'];
// Cơ cấu gốc 32 VĐV (điều lệ v2.2): 3 cặp A–D, 13 cặp B–C. Cơ cấu thật của giải tính bằng levelQuotaOf.
export const TTPM16_LEVEL_QUOTA = Object.freeze({ A: 3, B: 13, C: 13, D: 3 });
export const TTPM16_GROUPS = ['7', '8', '9', '10'];

// Bảng 7, 8, 9 cố định: cặp A–D ở số 1 + 3 cặp B–C. Bảng 10 nhận phần còn lại (4–5 cặp).
const SEEDED_GROUPS = ['7', '8', '9'];
const LAST_GROUP = '10';
const MIN_AD_PAIRS = SEEDED_GROUPS.length;
// Người dùng chốt 30/12/2026 (A 5, D 5): A–D có 4–5 cặp thì cặp A–D thứ 4, 5 vào đầu Bảng 10 để bảng nào cũng có A
const MAX_AD_PAIRS = 5;
const BC_PAIRS_PER_SEEDED_GROUP = 3;
const BC_SLOTS_IN_SEEDED_GROUPS = SEEDED_GROUPS.length * BC_PAIRS_PER_SEEDED_GROUP;
const LAST_GROUP_MIN_TEAMS = 4;
const LAST_GROUP_MAX_TEAMS = 5;
// Người dùng chốt 28/12/2026: thiếu B thì C dư tự ghép cặp C–C (1 hoặc 2 cặp), dồn về Bảng 10, sau các cặp B–C
const MAX_CC_PAIRS = 2;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// Số ô mỗi trình theo số VĐV đã nhận. Số cặp A–D = số người ít hơn giữa A và D, trong khoảng 3–5.
// Số cặp C–C = nửa phần C dư so với B (làm tròn lên, tối đa 2, không vượt chỗ trống của Bảng 10).
// Số ô B giữ cho Bảng 10 có 4–5 cặp. Người vượt quá số ô hiện "dư" ở tab bốc thăm.
export function levelQuotaOf(entries) {
  const soVdvTheoTrinh = Object.fromEntries(TTPM16_LEVELS.map(level => [level, 0]));
  for (const entry of Object.values(entries ?? {})) {
    if (entry?.level in soVdvTheoTrinh) soVdvTheoTrinh[entry.level]++;
  }
  const soCapAD = clamp(Math.min(soVdvTheoTrinh.A, soVdvTheoTrinh.D), MIN_AD_PAIRS, MAX_AD_PAIRS);
  const soCapADBang10 = soCapAD - MIN_AD_PAIRS;
  const soCapCC = clamp(Math.ceil((soVdvTheoTrinh.C - soVdvTheoTrinh.B) / 2), 0, Math.min(MAX_CC_PAIRS, LAST_GROUP_MAX_TEAMS - soCapADBang10));
  const soOB = clamp(soVdvTheoTrinh.B,
    Math.max(BC_SLOTS_IN_SEEDED_GROUPS, BC_SLOTS_IN_SEEDED_GROUPS + LAST_GROUP_MIN_TEAMS - soCapADBang10 - soCapCC),
    BC_SLOTS_IN_SEEDED_GROUPS + LAST_GROUP_MAX_TEAMS - soCapADBang10 - soCapCC);
  return { A: soCapAD, B: soOB, C: soOB + 2 * soCapCC, D: soCapAD };
}

// Ô bốc thăm quyết định cặp và bảng (spec §3). Mã đội `<bảng>-<số>`; VĐV trình cao hơn đứng trước.
// Bảng 10: cặp A–D thứ 4, 5 (nếu có), các cặp B–C còn lại, rồi cặp C–C (sau ô C cuối cùng đã ghép với B).
export function teamSlotsOf(levelQuota) {
  const teamSlots = {};
  SEEDED_GROUPS.forEach((group, groupIndex) => {
    teamSlots[`${group}-1`] = [`A${groupIndex + 1}`, `D${groupIndex + 1}`];
    for (let order = 2; order <= BC_PAIRS_PER_SEEDED_GROUP + 1; order++) {
      const soO = groupIndex * BC_PAIRS_PER_SEEDED_GROUP + order - 1;
      teamSlots[`${group}-${order}`] = [`B${soO}`, `C${soO}`];
    }
  });
  let lastGroupOrder = 1;
  for (let soO = MIN_AD_PAIRS + 1; soO <= levelQuota.A; soO++) {
    teamSlots[`${LAST_GROUP}-${lastGroupOrder++}`] = [`A${soO}`, `D${soO}`];
  }
  for (let soO = BC_SLOTS_IN_SEEDED_GROUPS + 1; soO <= levelQuota.B; soO++) {
    teamSlots[`${LAST_GROUP}-${lastGroupOrder++}`] = [`B${soO}`, `C${soO}`];
  }
  for (let soO = levelQuota.B + 1; soO < levelQuota.C; soO += 2) {
    teamSlots[`${LAST_GROUP}-${lastGroupOrder++}`] = [`C${soO}`, `C${soO + 1}`];
  }
  return teamSlots;
}

// Vòng tròn 4 đội: thứ tự cặp số trong bảng, đánh lần lượt trên sân của bảng
const GROUP_ROUND_PAIRS = [[1, 2], [3, 4], [1, 3], [2, 4], [1, 4], [2, 3]];

// Bảng 10 có 5 đội: 10 trận trong 7 lượt. Lượt 1–3 đánh 2 trận, trận thứ hai mượn sân của bảng 7/8/9
// đang nghỉ lượt đó (các cặp bảng nghỉ làm trọng tài). Mỗi đội đúng 4 trận, không đội nào 2 trận một lượt.
const FIVE_TEAM_SCHEDULE = [
  { round: 1, pair: [1, 2] }, { round: 1, pair: [3, 4], borrowedGroup: '7' },
  { round: 2, pair: [1, 3] }, { round: 2, pair: [2, 5], borrowedGroup: '8' },
  { round: 3, pair: [1, 4] }, { round: 3, pair: [3, 5], borrowedGroup: '9' },
  { round: 4, pair: [2, 4] }, { round: 5, pair: [1, 5] }, { round: 6, pair: [2, 3] }, { round: 7, pair: [4, 5] },
];
const FIVE_TEAM_GROUP_ROUNDS = 7;
const FOUR_TEAM_GROUP_ROUNDS = GROUP_ROUND_PAIRS.length;

const FIRST_ROUND_MINUTES = 16 * 60 + 5;
const GROUP_ROUND_GAP_MINUTES = 15;
// Loại trực tiếp không giới hạn giờ (người dùng chốt 30/12/2026), nên mỗi vòng để 25' kể cả lúc chuyển sân
const QUARTERFINAL_GAP_MINUTES = 20;
const SEMIFINAL_GAP_MINUTES = 25;
const FINAL_GAP_MINUTES = 25;

const clockText = phutTrongNgay => `${String(Math.floor(phutTrongNgay / 60)).padStart(2, '0')}:${String(phutTrongNgay % 60).padStart(2, '0')}`;

// Giờ từng lượt: vòng bảng cách 15', tứ kết sau lượt bảng cuối 20', bán kết sau tứ kết 25', chung kết sau bán kết 25'
export function roundTimesOf(soLuotVongBang) {
  const phutTheoLuot = {};
  for (let round = 1; round <= soLuotVongBang; round++) phutTheoLuot[round] = FIRST_ROUND_MINUTES + (round - 1) * GROUP_ROUND_GAP_MINUTES;
  phutTheoLuot[soLuotVongBang + 1] = phutTheoLuot[soLuotVongBang] + QUARTERFINAL_GAP_MINUTES;
  phutTheoLuot[soLuotVongBang + 2] = phutTheoLuot[soLuotVongBang + 1] + SEMIFINAL_GAP_MINUTES;
  phutTheoLuot[soLuotVongBang + 3] = phutTheoLuot[soLuotVongBang + 2] + FINAL_GAP_MINUTES;
  return Object.fromEntries(Object.entries(phutTheoLuot).map(([round, phut]) => [round, clockText(phut)]));
}

export const TTPM16_ROUND_TIMES = Object.freeze(roundTimesOf(FOUR_TEAM_GROUP_ROUNDS));

export const TTPM16_COURT_NAMES = Object.freeze({ 7: 'Sân 7', 8: 'Sân 8', 9: 'Sân 9', 10: 'Sân 10' });

// Vòng bảng chạm 11 không cần cách 2 (11–10 hợp lệ); TK, BK, CK chạm 11 cách 2; xử thua 0–11 mọi vòng;
// nhất, nhì mỗi bảng vào tứ kết (người dùng chốt 30/12/2026); bằng số trận thắng giữa đúng 2 đội thì xét đối đầu.
export const TTPM16_FORMAT = Object.freeze({
  id: TTPM16_FORMAT_ID,
  groupTarget: 11, groupWinMargin: 1,
  knockoutTarget: 11, knockoutWinMargin: 2,
  forfeitTargetGroup: 11, forfeitTargetKnockout: 11,
  advancePerGroup: 2, headToHead: true,
});

export const slotLabel = (level, slot) => `${level}${slot}`;

function isValidEntry(entry, levelQuota) {
  const quota = levelQuota[entry?.level];
  return Boolean(quota) && Number.isInteger(entry.slot) && entry.slot >= 1 && entry.slot <= quota;
}

// { 'A1': [playerId, …] } — một ô có hơn một người là bốc thăm trùng, BTC cần sửa
export function groupEntriesBySlot(entries, levelQuota = levelQuotaOf(entries)) {
  const playerIdsBySlot = {};
  for (const playerId of Object.keys(entries ?? {}).sort()) {
    const entry = entries[playerId];
    if (!isValidEntry(entry, levelQuota)) continue;
    const label = slotLabel(entry.level, entry.slot);
    (playerIdsBySlot[label] ??= []).push(playerId);
  }
  return playerIdsBySlot;
}

const groupMatch = ({ group, matchNumber, round, court, pair: [first, second] }) => ({
  id: `${TTPM16_EVENT_ID}-G${group}-${matchNumber}`,
  event: TTPM16_EVENT_ID, stage: 'G', label: `Bảng ${group}`, group,
  round, court, t1: `${group}-${first}`, t2: `${group}-${second}`,
});

// Bảng 4 đội đánh trên sân của mình. Khi Bảng 10 có 5 đội, bảng 7/8/9 nghỉ đúng lượt cho Bảng 10 mượn sân.
function buildFourTeamGroupMatches(group, dsLuotNghi) {
  const dsLuotDanh = Array.from({ length: FOUR_TEAM_GROUP_ROUNDS + dsLuotNghi.length }, (_, index) => index + 1)
    .filter(round => !dsLuotNghi.includes(round));
  return GROUP_ROUND_PAIRS.map((pair, index) => groupMatch({ group, matchNumber: index + 1, round: dsLuotDanh[index], court: Number(group), pair }));
}

function buildFiveTeamGroupMatches(group) {
  return FIVE_TEAM_SCHEDULE.map(({ round, pair, borrowedGroup }, index) =>
    groupMatch({ group, matchNumber: index + 1, round, court: Number(borrowedGroup ?? group), pair }));
}

// Tứ kết ghép chéo nhất bảng này với nhì bảng kia (7↔8, 9↔10), 4 trận cùng lúc trên 4 sân.
// Bán kết: thắng TK1 – thắng TK2, thắng TK3 – thắng TK4 (hai trận liền nhau trên nhánh đấu). Mỗi nhánh bán kết
// trộn đủ 4 bảng, nên hai cặp cùng bảng chỉ có thể gặp lại ở chung kết.
function buildKnockoutMatches(quarterfinalRound) {
  const knockoutMatch = ({ code, stage, label, round, court, src1, src2 }) => ({ id: `${TTPM16_EVENT_ID}-${code}`, event: TTPM16_EVENT_ID, stage, label, round, court, src1, src2 });
  const winnerOf = code => ({ winner: `${TTPM16_EVENT_ID}-${code}` });
  const semifinalRound = quarterfinalRound + 1;
  return [
    knockoutMatch({ code: 'QF1', stage: 'QF', label: 'Tứ kết 1', round: quarterfinalRound, court: 7, src1: { group: '7', rank: 1 }, src2: { group: '8', rank: 2 } }),
    knockoutMatch({ code: 'QF2', stage: 'QF', label: 'Tứ kết 2', round: quarterfinalRound, court: 8, src1: { group: '10', rank: 1 }, src2: { group: '9', rank: 2 } }),
    knockoutMatch({ code: 'QF3', stage: 'QF', label: 'Tứ kết 3', round: quarterfinalRound, court: 9, src1: { group: '9', rank: 1 }, src2: { group: '10', rank: 2 } }),
    knockoutMatch({ code: 'QF4', stage: 'QF', label: 'Tứ kết 4', round: quarterfinalRound, court: 10, src1: { group: '8', rank: 1 }, src2: { group: '7', rank: 2 } }),
    knockoutMatch({ code: 'SF1', stage: 'SF', label: 'Bán kết 1', round: semifinalRound, court: 7, src1: winnerOf('QF1'), src2: winnerOf('QF2') }),
    knockoutMatch({ code: 'SF2', stage: 'SF', label: 'Bán kết 2', round: semifinalRound, court: 8, src1: winnerOf('QF3'), src2: winnerOf('QF4') }),
    knockoutMatch({ code: 'F', stage: 'F', label: 'Chung kết', round: semifinalRound + 1, court: 7, src1: winnerOf('SF1'), src2: winnerOf('SF2') }),
  ];
}

// meta: /clb/tournaments/{id}/meta; entries: { playerId: { level, slot } }; players: /clb/players
export function buildTtpm16(meta, entries, players) {
  const levelQuota = levelQuotaOf(entries);
  const teamSlots = teamSlotsOf(levelQuota);
  const playerIdsBySlot = groupEntriesBySlot(entries, levelQuota);
  const playerIdAt = label => playerIdsBySlot[label]?.[0] ?? null;
  const nameAt = label => players?.[playerIdAt(label)]?.name ?? label;

  const teams = {};
  const playersOfTeam = {};
  for (const [code, labels] of Object.entries(teamSlots)) {
    const playerIds = labels.map(playerIdAt);
    playersOfTeam[code] = playerIds;
    // Ô chưa bốc thăm vẫn có tên để lịch đấu hiển thị được ngay: "A1 – D1"
    teams[code] = playerIds.some(Boolean) ? labels.map(nameAt) : [labels.join(' – ')];
  }

  const groups = Object.fromEntries(TTPM16_GROUPS.map(group => [group, Object.keys(teamSlots).filter(code => code.split('-')[0] === group)]));
  const isLastGroupFiveTeams = groups[LAST_GROUP].length === LAST_GROUP_MAX_TEAMS;
  const soLuotVongBang = isLastGroupFiveTeams ? FIVE_TEAM_GROUP_ROUNDS : FOUR_TEAM_GROUP_ROUNDS;
  const luotNghiTheoBang = Object.fromEntries(FIVE_TEAM_SCHEDULE.filter(lich => lich.borrowedGroup).map(lich => [lich.borrowedGroup, lich.round]));
  const groupMatches = [
    ...SEEDED_GROUPS.flatMap(group => buildFourTeamGroupMatches(group, isLastGroupFiveTeams ? [luotNghiTheoBang[group]] : [])),
    ...(isLastGroupFiveTeams ? buildFiveTeamGroupMatches(LAST_GROUP) : buildFourTeamGroupMatches(LAST_GROUP, [])),
  ].sort((a, b) => a.round - b.round || a.court - b.court);

  return {
    title: meta?.name ?? '',
    subtitle: 'CLB Pickleball EVNICT',
    date: meta?.date ?? '',
    dateText: meta?.dateText ?? '',
    venue: meta?.venue ?? '',
    hours: meta?.hours ?? '',
    courts: TTPM16_GROUPS.length,
    rounds: roundTimesOf(soLuotVongBang),
    courtNames: { ...TTPM16_COURT_NAMES },
    format: { ...TTPM16_FORMAT },
    events: [{ id: TTPM16_EVENT_ID, name: 'Đôi tự do', groups, teams }],
    teamPlayers: { [TTPM16_EVENT_ID]: playersOfTeam },
    matches: [...groupMatches, ...buildKnockoutMatches(soLuotVongBang + 1)],
    // Tab bốc thăm đọc cơ cấu ô từ đây để khớp đúng cách ghép cặp ở trên
    drawLayout: { levelQuota, teamSlots },
  };
}

// Thứ tự hiện danh sách giải: `order` lớn đứng trước (giải mới tạo lấy max + 1), rồi ngày gần hơn
export function compareTournaments(a, b) {
  return (b.order ?? 0) - (a.order ?? 0) || String(b.date ?? '').localeCompare(String(a.date ?? ''));
}
