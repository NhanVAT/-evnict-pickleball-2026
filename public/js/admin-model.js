// Nghiệp vụ thuần của trang BTC (/admin): bốc thăm, luật kết thúc trận, dựng multi-path update cho /clb.
// Không đụng DOM hay Firebase để test được bằng `node --test`; trang chỉ gọi store.clubUpdate với kết quả.
import { TTPM16_LEVELS, TTPM16_LEVEL_QUOTA, TTPM16_FORMAT_ID, levelQuotaOf } from './tournament-builder.js';
import { chuanHoaTen, taoSlugTuTen } from './player-id.js';
import { normalize } from './util.js';

export const REVIEW_STATUS = Object.freeze({ ACCEPTED: 'accepted', REJECTED: 'rejected' });

export const TOURNAMENT_STATUS_LABELS = Object.freeze({
  draft: 'Nháp (ẩn với VĐV)',
  registration: 'Mở đăng ký',
  closed: 'Đóng đăng ký',
  live: 'Đang thi đấu',
  done: 'Đã kết thúc',
});

export const GENDER_LABELS = Object.freeze({ M: 'Nam', F: 'Nữ' });

export const NEW_TOURNAMENT_CAPACITY = 32;

// Số nguyên ngẫu nhiên trong [0, soLuong) từ crypto; loại phần dư để mọi ô có xác suất như nhau
export function randomIndexFromCrypto(soLuong) {
  const khoangGiaTri = 2 ** 32;
  const nguongChapNhan = khoangGiaTri - (khoangGiaTri % soLuong);
  const buffer = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(buffer); } while (buffer[0] >= nguongChapNhan);
  return buffer[0] % soLuong;
}

const hasSlot = entry => entry?.slot !== null && entry?.slot !== undefined;

// Điền ô bốc thăm cho người chưa có số, theo từng nhóm trình. Không đụng người đã có số (kể cả số trùng,
// BTC tự sửa), nên bấm lại nhiều lần vẫn an toàn. Nhóm hết ô thì người còn lại nằm trong dsPlayerIdThieuO.
export function drawEmptySlots(entries, pickRandomIndex = randomIndexFromCrypto) {
  const slotTheoPlayerId = {};
  const dsPlayerIdThieuO = [];
  const levelQuota = levelQuotaOf(entries);
  for (const level of TTPM16_LEVELS) {
    const dsPlayerIdCungTrinh = Object.keys(entries ?? {}).filter(playerId => entries[playerId]?.level === level).sort();
    const slotDaDung = new Set(dsPlayerIdCungTrinh.filter(playerId => hasSlot(entries[playerId])).map(playerId => entries[playerId].slot));
    const dsSlotTrong = Array.from({ length: levelQuota[level] }, (_, index) => index + 1).filter(slot => !slotDaDung.has(slot));
    for (const playerId of dsPlayerIdCungTrinh.filter(playerIdCanBoc => !hasSlot(entries[playerIdCanBoc]))) {
      if (!dsSlotTrong.length) { dsPlayerIdThieuO.push(playerId); continue; }
      const [slot] = dsSlotTrong.splice(pickRandomIndex(dsSlotTrong.length), 1);
      slotTheoPlayerId[playerId] = slot;
    }
  }
  return { slotTheoPlayerId, dsPlayerIdThieuO };
}

export function buildDrawUpdate(tournamentId, slotTheoPlayerId) {
  return Object.fromEntries(Object.entries(slotTheoPlayerId)
    .map(([playerId, slot]) => [`tournaments/${tournamentId}/entries/${playerId}/slot`, slot]));
}

export function buildClearDrawUpdate(tournamentId, entries) {
  return Object.fromEntries(Object.keys(entries ?? {}).filter(playerId => hasSlot(entries[playerId]))
    .map(playerId => [`tournaments/${tournamentId}/entries/${playerId}/slot`, null]));
}

// Ván kết thúc khi một bên đạt `target` và hơn ít nhất `winMargin`. Tỷ số cuối hợp lệ khi điểm ngay trước đó
// (bên thắng kém 1) chưa kết thúc ván, vd ttpm16: vòng bảng 11–10 được, 12–10 không; BK/CK 12–10 được, 11–10 chưa.
export function checkFinishScore(score, rule) {
  const s1 = score?.s1 ?? 0;
  const s2 = score?.s2 ?? 0;
  if (s1 === s2) return { isFinishable: false, lyDo: 'Tỷ số đang hòa' };
  const diemThang = Math.max(s1, s2);
  const diemThua = Math.min(s1, s2);
  const isGameOver = (diemBenThang, diemBenThua) => diemBenThang >= rule.target && diemBenThang - diemBenThua >= rule.winMargin;
  if (diemThang < rule.target) return { isFinishable: false, lyDo: `Chưa bên nào đạt ${rule.target} điểm` };
  if (!isGameOver(diemThang, diemThua)) return { isFinishable: false, lyDo: `Phải hơn cách biệt ${rule.winMargin} điểm` };
  if (isGameOver(diemThang - 1, diemThua)) return { isFinishable: false, lyDo: `Ván đã kết thúc ở ${diemThang - 1}–${diemThua}, kiểm lại tỷ số` };
  return { isFinishable: true, lyDo: '' };
}

const tenChuan = name => normalize(chuanHoaTen(name));

// Gợi ý VĐV cùng tên (không dấu, bỏ khoảng trắng thừa): người trong CLB trước, rồi VĐV giải cũ chưa ghi vào CLB
export function suggestPlayersByName(name, clubPlayers, legacyPlayers) {
  const tenCanTim = tenChuan(name);
  if (!tenCanTim) return [];
  const dsGoiY = Object.entries(clubPlayers ?? {}).filter(([, player]) => tenChuan(player.name) === tenCanTim)
    .map(([playerId, player]) => ({ playerId, name: player.name, unit: player.unit ?? '', isInClub: true }));
  for (const [playerId, player] of Object.entries(legacyPlayers ?? {})) {
    if (clubPlayers?.[playerId] || tenChuan(player.name) !== tenCanTim) continue;
    dsGoiY.push({ playerId, name: player.name, unit: player.unit ?? '', isInClub: false });
  }
  return dsGoiY;
}

// Slug + hậu tố -2, -3… đầu tiên chưa dùng
function taoIdKhongTrung(slugGoc, idDaDung) {
  let idMoi = slugGoc;
  for (let hauTo = 2; idDaDung.has(idMoi); hauTo++) idMoi = `${slugGoc}-${hauTo}`;
  return idMoi;
}

// Mã cho VĐV mới: tên trùng slug của VĐV giải cũ chưa có trong CLB thì dùng đúng slug đó để lịch sử giải cũ
// nối vào; còn lại slug + hậu tố -2, -3 tránh mọi mã đã có ở CLB và giải cũ.
export function chooseNewPlayerId(name, clubPlayers, legacyPlayers) {
  const slugGoc = taoSlugTuTen(name);
  if (legacyPlayers?.[slugGoc] && !clubPlayers?.[slugGoc]) return { playerId: slugGoc, isLegacyHistory: true };
  const idDaDung = new Set([...Object.keys(clubPlayers ?? {}), ...Object.keys(legacyPlayers ?? {})]);
  return { playerId: taoIdKhongTrung(slugGoc, idDaDung), isLegacyHistory: false };
}

export const PLAYER_CHOICE_KIND = Object.freeze({ CLUB: 'club', LEGACY: 'legacy', NEW: 'new' });

// Các lựa chọn khi nhận một tên: gắn VĐV CLB cùng tên, nhận VĐV giải cũ cùng tên (ghi vào CLB bằng slug cũ),
// hoặc tạo người mới. Khi đã có lựa chọn giải cũ thì "người mới" là một người khác trùng tên nên lấy hậu tố.
export function buildPlayerChoices(name, clubPlayers, legacyPlayers) {
  const dsLuaChon = suggestPlayersByName(name, clubPlayers, legacyPlayers).map(goiY => ({
    playerId: goiY.playerId, name: goiY.name, unit: goiY.unit,
    kind: goiY.isInClub ? PLAYER_CHOICE_KIND.CLUB : PLAYER_CHOICE_KIND.LEGACY,
  }));
  const { playerId, isLegacyHistory } = chooseNewPlayerId(name, clubPlayers, legacyPlayers);
  const idDaDung = new Set([...Object.keys(clubPlayers ?? {}), ...Object.keys(legacyPlayers ?? {})]);
  const playerIdNguoiMoi = isLegacyHistory ? taoIdKhongTrung(playerId, idDaDung) : playerId;
  dsLuaChon.push({ playerId: playerIdNguoiMoi, name: chuanHoaTen(name), unit: '', kind: PLAYER_CHOICE_KIND.NEW });
  return dsLuaChon;
}

export function buildPlayerRecord({ name, unit, gender }, createdAt) {
  return { name: chuanHoaTen(name), unit: chuanHoaTen(unit), gender: GENDER_LABELS[gender] ? gender : '', createdAt };
}

function assertEntryInput({ playerId, level, entries }) {
  if (!playerId) throw new Error('Chưa chọn VĐV');
  if (!TTPM16_LEVEL_QUOTA[level]) throw new Error('Chưa chọn trình A–D');
  if (entries?.[playerId]) throw new Error('VĐV này đã có trong danh sách giải');
}

// Nhận một đăng ký: review + (VĐV mới nếu cần) + entry chưa bốc thăm, ghi trong một clubUpdate để không
// bao giờ có review "đã nhận" mà thiếu entry. newPlayer = null khi gắn với VĐV đã có trong /clb/players.
export function buildAcceptRegistrationUpdate({ tournamentId, registrationId, playerId, newPlayer, level, entries }) {
  assertEntryInput({ playerId, level, entries });
  const updates = {
    [`tournaments/${tournamentId}/review/${registrationId}`]: { status: REVIEW_STATUS.ACCEPTED, playerId },
    [`tournaments/${tournamentId}/entries/${playerId}`]: { level, slot: null },
  };
  if (newPlayer) updates[`players/${playerId}`] = newPlayer;
  return updates;
}

// VĐV do BTC mời bổ sung: không có đăng ký, chỉ có entry (và VĐV mới nếu cần)
export function buildAddInvitedPlayerUpdate({ tournamentId, playerId, newPlayer, level, entries }) {
  assertEntryInput({ playerId, level, entries });
  const updates = { [`tournaments/${tournamentId}/entries/${playerId}`]: { level, slot: null } };
  if (newPlayer) updates[`players/${playerId}`] = newPlayer;
  return updates;
}

export const buildRejectRegistrationUpdate = (tournamentId, registrationId) => ({
  [`tournaments/${tournamentId}/review/${registrationId}`]: { status: REVIEW_STATUS.REJECTED },
});

// Huỷ nhận: bỏ entry và review, giữ hồ sơ VĐV trong CLB (có thể đã có lịch sử ở giải khác)
export function buildUndoAcceptUpdate(tournamentId, registrationId, playerId) {
  const updates = { [`tournaments/${tournamentId}/entries/${playerId}`]: null };
  if (registrationId) updates[`tournaments/${tournamentId}/review/${registrationId}`] = null;
  return updates;
}

// Đổi trình thì bỏ số bốc thăm cũ, vì số chỉ có nghĩa trong nhóm trình
export const buildChangeLevelUpdate = (tournamentId, playerId, level) => ({
  [`tournaments/${tournamentId}/entries/${playerId}`]: { level, slot: null },
});

// Ghi VĐV giải EVNICT 2026 vào CLB: chỉ thêm người chưa có, không đè hồ sơ BTC đã sửa
export function buildLegacyImportUpdate(legacyPlayers, clubPlayers, createdAt) {
  const updates = {};
  for (const [playerId, player] of Object.entries(legacyPlayers ?? {})) {
    if (clubPlayers?.[playerId]) continue;
    updates[`players/${playerId}`] = buildPlayerRecord(player, createdAt);
  }
  return { updates, soVdvThem: Object.keys(updates).length };
}

// { A: { soVdv, quota, chenhLech }, … }; chenhLech < 0 là thiếu, > 0 là dư so với số ô của levelQuotaOf
export function countEntriesByLevel(entries) {
  const soVdvTheoTrinh = Object.fromEntries(TTPM16_LEVELS.map(level => [level, 0]));
  for (const entry of Object.values(entries ?? {})) {
    if (entry?.level in soVdvTheoTrinh) soVdvTheoTrinh[entry.level]++;
  }
  const levelQuota = levelQuotaOf(entries);
  return Object.fromEntries(TTPM16_LEVELS.map(level => {
    const quota = levelQuota[level];
    return [level, { soVdv: soVdvTheoTrinh[level], quota, chenhLech: soVdvTheoTrinh[level] - quota }];
  }));
}

// Giải mới: mã = slug của tên, trùng thì thêm hậu tố; order = lớn nhất + 1 để hiện đầu danh sách
export function createTournament(name, tournaments, reservedIds = []) {
  const tenGiai = chuanHoaTen(name);
  if (tenGiai.length < 2) throw new Error('Tên giải cần ít nhất 2 ký tự');
  const idDaDung = new Set([...Object.keys(tournaments ?? {}), ...reservedIds]);
  const tournamentId = taoIdKhongTrung(taoSlugTuTen(tenGiai), idDaDung);
  const dsOrder = Object.values(tournaments ?? {}).map(giai => Number(giai?.meta?.order) || 0);
  const order = Math.max(0, ...dsOrder) + 1;
  return {
    tournamentId,
    meta: {
      name: tenGiai, date: '', dateText: '', venue: '', hours: '',
      status: 'draft', capacity: NEW_TOURNAMENT_CAPACITY, format: TTPM16_FORMAT_ID, order,
    },
  };
}
