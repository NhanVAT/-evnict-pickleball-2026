// Sinh đối tượng giải `t` (cùng cấu trúc public/data/tournament.json) từ dữ liệu giải trong /clb.
// Module thuần: chạy được trong trình duyệt và Node để test.

export const TTPM16_FORMAT_ID = 'ttpm16';
export const TTPM16_EVENT_ID = 'DT';
export const TTPM16_LEVELS = ['A', 'B', 'C', 'D'];
// Cơ cấu 32 VĐV theo điều lệ v2.2: 3 cặp A–D, 13 cặp B–C
export const TTPM16_LEVEL_QUOTA = Object.freeze({ A: 3, B: 13, C: 13, D: 3 });
export const TTPM16_GROUPS = ['7', '8', '9', '10'];

// Ô bốc thăm quyết định cặp và bảng (spec §3). Mã đội `<bảng>-<số>`; VĐV trình cao hơn đứng trước.
export const TTPM16_TEAM_SLOTS = Object.freeze({
  '7-1': ['A1', 'D1'], '8-1': ['A2', 'D2'], '9-1': ['A3', 'D3'], '10-1': ['B10', 'C10'],
  '7-2': ['B1', 'C1'], '8-2': ['B4', 'C4'], '9-2': ['B7', 'C7'], '10-2': ['B11', 'C11'],
  '7-3': ['B2', 'C2'], '8-3': ['B5', 'C5'], '9-3': ['B8', 'C8'], '10-3': ['B12', 'C12'],
  '7-4': ['B3', 'C3'], '8-4': ['B6', 'C6'], '9-4': ['B9', 'C9'], '10-4': ['B13', 'C13'],
});

// Vòng tròn 4 đội: thứ tự cặp số trong bảng theo lượt 1…6
const GROUP_ROUND_PAIRS = [[1, 2], [3, 4], [1, 3], [2, 4], [1, 4], [2, 3]];

export const TTPM16_ROUND_TIMES = Object.freeze({
  1: '16:05', 2: '16:20', 3: '16:35', 4: '16:50', 5: '17:05', 6: '17:20', 7: '17:40', 8: '18:05',
});

export const TTPM16_COURT_NAMES = Object.freeze({ 7: 'Sân 7', 8: 'Sân 8', 9: 'Sân 9', 10: 'Sân 10' });

// Vòng bảng chạm 11 không cần cách 2 (11–10 hợp lệ); BK, CK chạm 11 cách 2; xử thua 0–11 mọi vòng;
// chỉ nhất bảng đi tiếp; bằng số trận thắng giữa đúng 2 đội thì xét đối đầu.
export const TTPM16_FORMAT = Object.freeze({
  id: TTPM16_FORMAT_ID,
  groupTarget: 11, groupWinMargin: 1,
  knockoutTarget: 11, knockoutWinMargin: 2,
  forfeitTargetGroup: 11, forfeitTargetKnockout: 11,
  advancePerGroup: 1, headToHead: true,
});

export const slotLabel = (level, slot) => `${level}${slot}`;

function isValidEntry(entry) {
  const quota = TTPM16_LEVEL_QUOTA[entry?.level];
  return Boolean(quota) && Number.isInteger(entry.slot) && entry.slot >= 1 && entry.slot <= quota;
}

// { 'A1': [playerId, …] } — một ô có hơn một người là bốc thăm trùng, BTC cần sửa
export function groupEntriesBySlot(entries) {
  const playerIdsBySlot = {};
  for (const playerId of Object.keys(entries ?? {}).sort()) {
    const entry = entries[playerId];
    if (!isValidEntry(entry)) continue;
    const label = slotLabel(entry.level, entry.slot);
    (playerIdsBySlot[label] ??= []).push(playerId);
  }
  return playerIdsBySlot;
}

function buildGroupMatches(group) {
  return GROUP_ROUND_PAIRS.map(([first, second], index) => ({
    id: `${TTPM16_EVENT_ID}-G${group}-${index + 1}`,
    event: TTPM16_EVENT_ID, stage: 'G', label: `Bảng ${group}`, group,
    round: index + 1, court: Number(group),
    t1: `${group}-${first}`, t2: `${group}-${second}`,
  }));
}

function buildKnockoutMatches() {
  const knockoutMatch = ({ code, stage, label, round, court, src1, src2 }) => ({ id: `${TTPM16_EVENT_ID}-${code}`, event: TTPM16_EVENT_ID, stage, label, round, court, src1, src2 });
  return [
    knockoutMatch({ code: 'SF1', stage: 'SF', label: 'Bán kết 1', round: 7, court: 7, src1: { group: '7', rank: 1 }, src2: { group: '10', rank: 1 } }),
    knockoutMatch({ code: 'SF2', stage: 'SF', label: 'Bán kết 2', round: 7, court: 8, src1: { group: '8', rank: 1 }, src2: { group: '9', rank: 1 } }),
    knockoutMatch({ code: 'F', stage: 'F', label: 'Chung kết', round: 8, court: 7, src1: { winner: `${TTPM16_EVENT_ID}-SF1` }, src2: { winner: `${TTPM16_EVENT_ID}-SF2` } }),
  ];
}

// meta: /clb/tournaments/{id}/meta; entries: { playerId: { level, slot } }; players: /clb/players
export function buildTtpm16(meta, entries, players) {
  const playerIdsBySlot = groupEntriesBySlot(entries);
  const playerIdAt = label => playerIdsBySlot[label]?.[0] ?? null;
  const nameAt = label => players?.[playerIdAt(label)]?.name ?? label;

  const teams = {};
  const playersOfTeam = {};
  for (const [code, labels] of Object.entries(TTPM16_TEAM_SLOTS)) {
    const playerIds = labels.map(playerIdAt);
    playersOfTeam[code] = playerIds;
    // Ô chưa bốc thăm vẫn có tên để lịch đấu hiển thị được ngay: "A1 – D1"
    teams[code] = playerIds.some(Boolean) ? labels.map(nameAt) : [labels.join(' – ')];
  }

  const groups = Object.fromEntries(TTPM16_GROUPS.map(group => [group, [1, 2, 3, 4].map(order => `${group}-${order}`)]));
  const groupMatches = TTPM16_GROUPS.flatMap(buildGroupMatches)
    .sort((a, b) => a.round - b.round || a.court - b.court);

  return {
    title: meta?.name ?? '',
    subtitle: 'CLB Pickleball EVNICT',
    date: meta?.date ?? '',
    dateText: meta?.dateText ?? '',
    venue: meta?.venue ?? '',
    hours: meta?.hours ?? '',
    courts: TTPM16_GROUPS.length,
    rounds: { ...TTPM16_ROUND_TIMES },
    courtNames: { ...TTPM16_COURT_NAMES },
    format: { ...TTPM16_FORMAT },
    events: [{ id: TTPM16_EVENT_ID, name: 'Đôi tự do', groups, teams }],
    teamPlayers: { [TTPM16_EVENT_ID]: playersOfTeam },
    matches: [...groupMatches, ...buildKnockoutMatches()],
  };
}

// Thứ tự hiện danh sách giải: `order` lớn đứng trước (giải mới tạo lấy max + 1), rồi ngày gần hơn
export function compareTournaments(a, b) {
  return (b.order ?? 0) - (a.order ?? 0) || String(b.date ?? '').localeCompare(String(a.date ?? ''));
}
