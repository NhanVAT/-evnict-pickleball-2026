// Ghép dữ liệu CLB (/clb) với giải lưu trữ EVNICT 2026 thành một mô hình chung cho các trang công khai,
// cùng các luật nhỏ của trang (đăng ký, danh sách, liên kết giữa các trang).
// Module thuần: không fetch, không đụng DOM, nên test được bằng node --test.
import { formatOf } from './engine.js';
import { buildTtpm16, compareTournaments, slotLabel, TTPM16_FORMAT_ID, TTPM16_LEVELS } from './tournament-builder.js';
import { collectMatchResults, tinhDiemClb, xepHangClb } from './club-points.js';
import { chuanHoaTen } from './player-id.js';
import { normalize } from './util.js';

export const TOURNAMENT_STATUS = Object.freeze({
  DRAFT: 'draft', REGISTRATION: 'registration', CLOSED: 'closed', LIVE: 'live', DONE: 'done',
});

export const STATUS_LABELS = Object.freeze({
  [TOURNAMENT_STATUS.REGISTRATION]: 'Đang mở đăng ký',
  [TOURNAMENT_STATUS.CLOSED]: 'Đã đóng đăng ký',
  [TOURNAMENT_STATUS.LIVE]: 'Đang thi đấu',
  [TOURNAMENT_STATUS.DONE]: 'Đã kết thúc',
});

export const REVIEW_STATUS = Object.freeze({ ACCEPTED: 'accepted', REJECTED: 'rejected' });

// Khớp luật validate của /clb/tournaments/$id/registrations trong database.rules.json
export const REGISTRATION_LIMITS = Object.freeze({ nameMin: 2, nameMax: 60, unitMin: 1, unitMax: 40, noteMax: 200 });

export const GENDER_OPTIONS = Object.freeze([
  { value: 'M', label: 'Nam' },
  { value: 'F', label: 'Nữ' },
]);

// '' = Chưa rõ: luật DB chấp nhận chuỗi rỗng, BTC sẽ tự xếp trình
export const SELF_LEVEL_OPTIONS = Object.freeze([
  { value: 'A', label: 'A', moTa: 'Đánh tốt nhất, thường xuyên thi đấu' },
  { value: 'B', label: 'B', moTa: 'Khá' },
  { value: 'C', label: 'C', moTa: 'Trung bình' },
  { value: 'D', label: 'D', moTa: 'Mới chơi' },
  { value: '', label: 'Chưa rõ', moTa: 'Để Ban tổ chức xếp' },
]);

// Các trang công khai; Firebase cleanUrls tự chuyển `giai.html` về `/giai`, nên link `.html` chạy được cả hai nơi
export const PAGE_FILES = Object.freeze({
  index: './', giai: 'giai.html', dangKy: 'dang-ky.html', bxh: 'bxh.html', vdv: 'vdv.html',
});

// ---------- VĐV và giải

// Gộp theo từng trường: /clb/players thắng, VĐV giải cũ chưa ghi vào CLB vẫn có tên
export function mergePlayers(legacyPlayers, clubPlayers) {
  const merged = {};
  for (const [playerId, player] of Object.entries(legacyPlayers ?? {})) merged[playerId] = { ...player };
  for (const [playerId, player] of Object.entries(clubPlayers ?? {})) merged[playerId] = { ...merged[playerId], ...player };
  return merged;
}

const isRejected = (tournamentNode, registrationId) => tournamentNode?.review?.[registrationId]?.status === REVIEW_STATUS.REJECTED;

// Số người đã đăng ký = mọi đăng ký trừ người bị BTC loại, cộng VĐV do BTC thêm thẳng (có entries, không có đăng ký).
// Đếm đúng như số dòng tab Danh sách để thanh "x/34" khớp danh sách (người dùng báo lệch 31/34 ngày 30/12/2026).
export function countActiveRegistrations(tournamentNode) {
  return buildRegistrationRows(tournamentNode).length;
}

// Dựng đối tượng giải `t` cho giải trong /clb; thể thức chưa hỗ trợ thì trả null để trang báo rõ
export function buildClubTournamentT(meta, tournamentNode, players) {
  if (meta?.format !== TTPM16_FORMAT_ID) return null;
  return buildTtpm16(meta, tournamentNode?.entries ?? {}, players ?? {});
}

// Giải hiện cho VĐV: giải cũ + giải trong /clb trừ bản nháp, sắp theo compareTournaments
export function listPublicTournaments({ legacy, clubTournaments, players }) {
  const dsGiai = [];
  if (legacy) {
    dsGiai.push({ id: legacy.id, meta: legacy.meta, isLegacy: true, t: legacy.t, node: null, registrationCount: 0 });
  }
  for (const [tournamentId, tournamentNode] of Object.entries(clubTournaments ?? {})) {
    const meta = tournamentNode?.meta;
    if (!meta || meta.status === TOURNAMENT_STATUS.DRAFT) continue;
    dsGiai.push({
      id: tournamentId, meta, isLegacy: false, node: tournamentNode,
      t: buildClubTournamentT(meta, tournamentNode, players),
      registrationCount: countActiveRegistrations(tournamentNode),
    });
  }
  return dsGiai.sort((a, b) => compareTournaments(a.meta, b.meta));
}

// legacyScores = { scores, overrides } của giải cũ (node gốc /scores, /overrides)
export function buildClubModel({ legacy = null, legacyScores = null, club = null } = {}) {
  const players = mergePlayers(legacy?.players, club?.players);
  const tournaments = listPublicTournaments({ legacy, clubTournaments: club?.tournaments, players });
  const dsGiaiTinhDiem = tournaments.filter(giai => giai.t).map(giai => ({
    id: giai.id, name: giai.meta.name, date: giai.meta.date, t: giai.t,
    scores: (giai.isLegacy ? legacyScores?.scores : giai.node?.scores) ?? {},
    overrides: (giai.isLegacy ? legacyScores?.overrides : giai.node?.overrides) ?? {},
  }));
  const diemTheoVdv = tinhDiemClb(collectMatchResults(dsGiaiTinhDiem));
  return { players, tournaments, diemTheoVdv, bangXepHang: xepHangClb(diemTheoVdv, players) };
}

// ---------- Danh sách đăng ký (tab Danh sách của trang giải)

function entryInfo(entry) {
  if (!entry?.level) return { level: null, slot: null, slotText: '' };
  const isDrawn = Number.isInteger(entry.slot);
  return { level: entry.level, slot: isDrawn ? entry.slot : null, slotText: isDrawn ? slotLabel(entry.level, entry.slot) : '' };
}

// Thứ tự hiển thị theo trình BTC xếp (người dùng yêu cầu 25/12/2026): A→D, trong cùng trình theo số bốc thăm
// (chưa bốc thì theo giờ đăng ký); người chưa được xếp trình đứng sau, theo giờ đăng ký.
const levelRankOf = level => (TTPM16_LEVELS.includes(level) ? TTPM16_LEVELS.indexOf(level) : TTPM16_LEVELS.length);
const slotRankOf = slot => (Number.isInteger(slot) ? slot : Number.MAX_SAFE_INTEGER);

function compareRegistrationRows(dongTruoc, dongSau) {
  return levelRankOf(dongTruoc.level) - levelRankOf(dongSau.level)
    || slotRankOf(dongTruoc.slot) - slotRankOf(dongSau.slot)
    || dongTruoc.createdAt - dongSau.createdAt
    || dongTruoc.name.localeCompare(dongSau.name, 'vi');
}

// Người bị loại ẩn đi; trình chỉ hiện khi BTC đã nhận và đã xếp (có entries), còn lại là "Chờ duyệt".
// VĐV do BTC mời thêm (có entries nhưng không gắn đăng ký nào) xếp theo trình như mọi người.
export function buildRegistrationRows(tournamentNode, players = {}) {
  const review = tournamentNode?.review ?? {};
  const entries = tournamentNode?.entries ?? {};
  const dsDong = Object.entries(tournamentNode?.registrations ?? {})
    .filter(([registrationId]) => !isRejected(tournamentNode, registrationId))
    .map(([registrationId, registration]) => {
      const reviewOfRegistration = review[registrationId];
      const playerId = reviewOfRegistration?.status === REVIEW_STATUS.ACCEPTED ? (reviewOfRegistration.playerId ?? registration.playerId ?? null) : null;
      return {
        registrationId, playerId, name: registration.name ?? '', unit: registration.unit ?? '',
        createdAt: registration.createdAt ?? 0, isInvited: false,
        ...entryInfo(playerId ? entries[playerId] : null),
      };
    });
  const dsPlayerIdDaGan = new Set(dsDong.map(dong => dong.playerId).filter(Boolean));
  const dsDongMoiThem = Object.keys(entries).filter(playerId => !dsPlayerIdDaGan.has(playerId)).map(playerId => ({
    registrationId: null, playerId, name: players[playerId]?.name ?? playerId, unit: players[playerId]?.unit ?? '',
    createdAt: 0, isInvited: true, ...entryInfo(entries[playerId]),
  }));
  return [...dsDong, ...dsDongMoiThem].sort(compareRegistrationRows);
}

// ---------- Đăng ký

// Firebase đếm độ dài theo UTF-16 như String.length; chuẩn NFC để chữ có dấu gõ từ bàn phím khác nhau dài như nhau
const cleanText = value => chuanHoaTen(String(value ?? '').normalize('NFC'));
const nameKeyExact = name => cleanText(name).toLocaleLowerCase('vi');
const nameKeyLoose = name => normalize(chuanHoaTen(name));

// Chỉ gắn playerId khi tên trùng khít đúng một VĐV trong /clb/players: luật DB từ chối mã không có ở đó,
// và hai VĐV cùng tên thì để BTC tự chọn khi duyệt.
export function findClubPlayerIdByName(name, clubPlayers) {
  const key = nameKeyExact(name);
  if (!key) return null;
  const dsKhop = Object.entries(clubPlayers ?? {}).filter(([, player]) => nameKeyExact(player?.name) === key);
  return dsKhop.length === 1 ? dsKhop[0][0] : null;
}

// Cảnh báo (không chặn) khi tên, bỏ dấu và hoa thường, đã có trong danh sách đăng ký còn hiệu lực
export function isNameAlreadyRegistered(tournamentNode, name) {
  const key = nameKeyLoose(name);
  if (!key) return false;
  return Object.entries(tournamentNode?.registrations ?? {})
    .some(([registrationId, registration]) => !isRejected(tournamentNode, registrationId) && nameKeyLoose(registration?.name) === key);
}

// Gợi ý tên: VĐV CLB trước, rồi VĐV giải cũ; bỏ trùng theo tên không dấu
export function buildNameSuggestions(clubPlayers, legacyPlayers) {
  const dsTen = [];
  const daCo = new Set();
  for (const player of [...Object.values(clubPlayers ?? {}), ...Object.values(legacyPlayers ?? {})]) {
    const key = nameKeyLoose(player?.name);
    if (!key || daCo.has(key)) continue;
    daCo.add(key);
    dsTen.push(cleanText(player.name));
  }
  return dsTen.sort((a, b) => normalize(a).localeCompare(normalize(b)));
}

function validateLength(value, min, max, label) {
  if (!value.length) return `Nhập ${label.toLocaleLowerCase('vi')}.`;
  if (value.length < min) return `${label} cần ít nhất ${min} ký tự.`;
  if (value.length > max) return `${label} tối đa ${max} ký tự (đang có ${value.length}).`;
  return '';
}

// input = { name, unit, gender, selfLevel (null = chưa chọn), note } → { errors, payload | null }.
// payload đúng các trường luật DB cho phép; createdAt do store điền bằng giờ máy chủ.
export function prepareRegistration(input, clubPlayers) {
  const values = {
    name: cleanText(input?.name), unit: cleanText(input?.unit),
    gender: input?.gender ?? '', selfLevel: input?.selfLevel ?? null,
    note: String(input?.note ?? '').normalize('NFC').trim(),
  };
  const errors = {};
  const nameError = validateLength(values.name, REGISTRATION_LIMITS.nameMin, REGISTRATION_LIMITS.nameMax, 'Họ tên');
  const unitError = validateLength(values.unit, REGISTRATION_LIMITS.unitMin, REGISTRATION_LIMITS.unitMax, 'Phòng/đơn vị');
  if (nameError) errors.name = nameError;
  if (unitError) errors.unit = unitError;
  if (!GENDER_OPTIONS.some(option => option.value === values.gender)) errors.gender = 'Chọn giới tính.';
  if (!SELF_LEVEL_OPTIONS.some(option => option.value === values.selfLevel)) errors.selfLevel = 'Chọn trình tự đánh giá (hoặc Chưa rõ).';
  if (values.note.length > REGISTRATION_LIMITS.noteMax) errors.note = `Ghi chú tối đa ${REGISTRATION_LIMITS.noteMax} ký tự (đang có ${values.note.length}).`;
  if (Object.keys(errors).length) return { errors, payload: null };

  const payload = { name: values.name, unit: values.unit, gender: values.gender, selfLevel: values.selfLevel, note: values.note };
  const playerId = findClubPlayerIdByName(values.name, clubPlayers);
  if (playerId) payload.playerId = playerId;
  return { errors, payload };
}

// null = đang mở đăng ký; ngược lại là câu giải thích vì sao form bị khoá
export function registrationClosedReason(meta) {
  switch (meta?.status) {
    case TOURNAMENT_STATUS.REGISTRATION: return null;
    case TOURNAMENT_STATUS.CLOSED: return 'Ban tổ chức đã đóng đăng ký giải này. Cần bổ sung thì liên hệ trực tiếp Ban tổ chức.';
    case TOURNAMENT_STATUS.LIVE: return 'Giải đang thi đấu nên không nhận đăng ký nữa.';
    case TOURNAMENT_STATUS.DONE: return 'Giải đã kết thúc.';
    default: return 'Giải này chưa mở đăng ký.';
  }
}

// Lỗi ghi Firebase: bị luật từ chối thì nói rõ, còn lại coi là lỗi mạng
export function describeWriteError(error) {
  const errorText = `${error?.code ?? ''} ${error?.message ?? ''}`;
  if (/permission[_ ]denied/i.test(errorText)) {
    return 'Hệ thống không nhận đăng ký: có thể Ban tổ chức vừa đóng đăng ký, hoặc thông tin chưa hợp lệ. Tải lại trang để xem tình trạng mới nhất.';
  }
  return 'Chưa gửi được đăng ký (mất mạng hoặc máy chủ chưa phản hồi). Kiểm tra kết nối rồi bấm Gửi lại.';
}

// ---------- Hiển thị

// Điểm CLB có dấu: +11, −5 (dấu trừ toán học cho dễ đọc), 0
export function formatSignedPoints(diem) {
  const value = Number(diem) || 0;
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '0';
}

// Lịch sử trận của VĐV: giải gần nhất trước, trong một giải thì lượt sau trước
export function sortHistoryNewestFirst(lichSu) {
  return [...(lichSu ?? [])].sort((a, b) => String(b.tournamentDate ?? '').localeCompare(String(a.tournamentDate ?? ''))
    || String(b.tournamentId).localeCompare(String(a.tournamentId))
    || (b.round ?? 0) - (a.round ?? 0)
    || String(b.matchId).localeCompare(String(a.matchId)));
}

// Tìm trong bảng điểm theo tên hoặc phòng, không dấu
export function filterLeaderboard(dsDong, query) {
  const key = normalize(String(query ?? '').trim());
  if (!key) return dsDong;
  return dsDong.filter(dong => normalize(dong.name).includes(key) || normalize(dong.unit).includes(key));
}

// Câu mô tả thể thức ở tab Tổng quan; giải cũ ra đúng câu của trang cũ
export function describeMatchFormat(t) {
  const format = formatOf(t);
  const marginNote = margin => (margin <= 1 ? ' (không cần cách 2)' : '');
  return `Vòng bảng chạm ${format.groupTarget}${marginNote(format.groupWinMargin)}, loại trực tiếp chạm ${format.knockoutTarget}${marginNote(format.knockoutWinMargin)}`;
}

// Chú thích dưới tab Bảng đấu
export function describeGroupRule(t) {
  const format = formatOf(t);
  const tieRule = format.headToHead
    ? 'Bằng điểm: nếu đúng 2 đội thì xét đối đầu, rồi hiệu số, rồi tổng điểm ghi được.'
    : 'Bằng điểm thì xét hiệu số, rồi tổng điểm ghi được.';
  const advanceRule = format.advancePerGroup === 1
    ? 'Nhất mỗi bảng (dòng tô màu) vào vòng loại trực tiếp.'
    : 'Nhất và nhì mỗi bảng (dòng tô màu) vào vòng loại trực tiếp.';
  return `Thắng được 3 điểm. ${tieRule} ${advanceRule}`;
}

// Link giữa các trang: giữ `?demo` để bấm qua lại vẫn ở chế độ thử, không mang theo `seed=`
export function buildPageHref(page, params = {}, { isDemo = false, hash = '' } = {}) {
  const file = PAGE_FILES[page] ?? PAGE_FILES.index;
  const dsThamSo = Object.entries(params ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  if (isDemo) dsThamSo.push('demo');
  const query = dsThamSo.length ? `?${dsThamSo.join('&')}` : '';
  return `${file}${query}${hash ? `#${hash}` : ''}`;
}
