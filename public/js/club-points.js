// Điểm CLB (spec §2): mọi VĐV bắt đầu 0, chỉ tính trận đôi đã kết thúc.
// Mỗi VĐV đội thắng +|s1 - s2|, mỗi VĐV đội thua −|s1 - s2| (không chia đôi).
// Trận xử thua vẫn tính theo tỷ số đã ghi, vì nó thể hiện trách nhiệm của VĐV.
import { buildView } from './engine.js';
import { normalize } from './util.js';

// t.teamPlayers[eventId][code] = [playerId | null, playerId | null]
export const playerIdsOfTeam = (t, eventId, code) => t?.teamPlayers?.[eventId]?.[code] ?? [];

const isDoublesTeam = playerIds => playerIds.length === 2 && playerIds.every(Boolean) && playerIds[0] !== playerIds[1];

function collectFromTournament(giai) {
  const view = giai.view ?? buildView(giai.t, giai.scores ?? {}, giai.overrides ?? {});
  const eventNameById = Object.fromEntries((giai.t.events ?? []).map(ev => [ev.id, ev.name]));
  const dsKetQua = [];
  const dsTranDaXong = view.matches.filter(match => match.status === 'done' && match.winner)
    .sort((a, b) => a.round - b.round || a.court - b.court);
  for (const match of dsTranDaXong) {
    const team1Players = playerIdsOfTeam(giai.t, match.event, match.team1);
    const team2Players = playerIdsOfTeam(giai.t, match.event, match.team2);
    if (!isDoublesTeam(team1Players) || !isDoublesTeam(team2Players)) continue;
    dsKetQua.push({
      tournamentId: giai.id, tournamentName: giai.name ?? giai.t.title ?? '', tournamentDate: giai.date ?? giai.t.date ?? '',
      eventId: match.event, eventName: eventNameById[match.event] ?? match.event,
      matchId: match.id, matchLabel: match.label, round: match.round,
      team1Players: [...team1Players], team2Players: [...team2Players],
      s1: match.score.s1, s2: match.score.s2, winner: match.winner,
      isForfeit: Boolean(match.score.forfeit),
    });
  }
  return dsKetQua;
}

// dsGiai: [{ id, name, date?, t (có teamPlayers), view? }] — thiếu view thì tự dựng từ scores/overrides
export function collectMatchResults(dsGiai) {
  return (dsGiai ?? []).flatMap(collectFromTournament);
}

function historyEntry(ketQua, side, playerId) {
  const ownPlayers = side === 1 ? ketQua.team1Players : ketQua.team2Players;
  const isWin = ketQua.winner === side;
  const hieuSo = Math.abs(ketQua.s1 - ketQua.s2);
  return {
    tournamentId: ketQua.tournamentId, tournamentName: ketQua.tournamentName, tournamentDate: ketQua.tournamentDate,
    eventId: ketQua.eventId, eventName: ketQua.eventName,
    matchId: ketQua.matchId, matchLabel: ketQua.matchLabel, round: ketQua.round,
    partnerId: ownPlayers.find(id => id !== playerId),
    opponentIds: [...(side === 1 ? ketQua.team2Players : ketQua.team1Players)],
    scoreFor: side === 1 ? ketQua.s1 : ketQua.s2,
    scoreAgainst: side === 1 ? ketQua.s2 : ketQua.s1,
    isWin, isForfeit: ketQua.isForfeit,
    delta: isWin ? hieuSo : -hieuSo,
  };
}

// → { playerId: { diem, soTran, thang, thua, lichSu: [historyEntry] } }, lịch sử theo thứ tự dsKetQua
export function tinhDiemClb(dsKetQua) {
  const diemTheoVdv = {};
  for (const ketQua of dsKetQua ?? []) {
    for (const side of [1, 2]) {
      for (const playerId of side === 1 ? ketQua.team1Players : ketQua.team2Players) {
        const entry = historyEntry(ketQua, side, playerId);
        const tongHop = (diemTheoVdv[playerId] ??= { diem: 0, soTran: 0, thang: 0, thua: 0, lichSu: [] });
        tongHop.diem += entry.delta;
        tongHop.soTran++;
        if (entry.isWin) tongHop.thang++; else tongHop.thua++;
        tongHop.lichSu.push(entry);
      }
    }
  }
  return diemTheoVdv;
}

// Bảng xếp hạng: điểm giảm dần (bằng điểm thì đồng hạng), rồi số trận thắng, rồi tên.
// players: /clb/players (+ VĐV giải cũ chưa ghi vào CLB) để lấy tên, phòng.
export function xepHangClb(diemTheoVdv, players = {}, { shouldIncludeUnplayed = false } = {}) {
  const dsPlayerId = new Set(Object.keys(diemTheoVdv ?? {}));
  if (shouldIncludeUnplayed) Object.keys(players ?? {}).forEach(playerId => dsPlayerId.add(playerId));
  const dsDong = [...dsPlayerId].map(playerId => {
    const tongHop = diemTheoVdv?.[playerId] ?? { diem: 0, soTran: 0, thang: 0, thua: 0 };
    const player = players?.[playerId] ?? {};
    return {
      playerId, name: player.name ?? playerId, unit: player.unit ?? '', gender: player.gender ?? '',
      diem: tongHop.diem, soTran: tongHop.soTran, thang: tongHop.thang, thua: tongHop.thua,
    };
  });
  dsDong.sort((a, b) => b.diem - a.diem || b.thang - a.thang || normalize(a.name).localeCompare(normalize(b.name)));
  dsDong.forEach((dong, index) => {
    dong.hang = index > 0 && dsDong[index - 1].diem === dong.diem ? dsDong[index - 1].hang : index + 1;
  });
  return dsDong;
}
