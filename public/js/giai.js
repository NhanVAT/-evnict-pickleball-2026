// Trang một giải: /giai?id=<id>. Giải cũ EVNICT 2026 đọc data/tournament.json + /scores (giống hệt trang cũ),
// giải trong /clb dựng lịch bằng buildTtpm16 + /clb/tournaments/<id>/scores|overrides, thêm tab Danh sách.
import { buildView, nameOf } from './engine.js';
import { esc, normalize, load, save, byRoundCourt, courtName } from './util.js';
import { LEGACY_TOURNAMENT_ID, loadLegacyTournament } from './legacy.js';
import {
  buildClubTournamentT, buildRegistrationRows, countActiveRegistrations, describeGroupRule, describeMatchFormat,
  STATUS_LABELS, TOURNAMENT_STATUS,
} from './club-data.js';
import { setupSiteNav, connectStore, getPageParam, pageHref, stateBoxHtml, homeLinkHtml } from './page-shell.js';
import { avatarHtml } from './club-render.js';

const $ = s => document.querySelector(s);
const tournamentId = getPageParam('id');
const isLegacy = tournamentId === LEGACY_TOURNAMENT_ID;
const TABS = isLegacy ? ['home', 'groups', 'bracket'] : ['home', 'groups', 'bracket', 'list'];
const OLD_TABS = { schedule: 'groups', standings: 'groups' }; // link cũ vẫn mở đúng tab
const STAGE_TITLE = { QF: 'Tứ kết', SF: 'Bán kết', F: 'Chung kết' };
// Giải cũ giữ đúng câu trạng thái của trang cũ
const LEGACY_CONNECTION_TEXTS = {
  online: 'Tỷ số cập nhật trực tiếp',
  offline: 'Mất kết nối, đang thử lại…',
  unavailable: 'Chưa tải được tỷ số trực tiếp. Lịch đấu vẫn xem được',
};
// Giải cũ giữ khoá localStorage cũ để người xem quay lại vẫn ở đúng nội dung đã chọn
const storageKeyOf = name => (isLegacy ? `pb-${name}` : `pb-${name}-${tournamentId}`);

const state = {
  grp: load(storageKeyOf('grp'), 'MD'), bracket: load(storageKeyOf('bracket'), 'MD'), q: load('pb-q', ''),
};
let t = null;
let EVENTS = {};
let view = null;
let assign = {}; // matchId → uid trọng tài (chỉ giải cũ)
let REF_NAME = {};
let tournamentMeta = null;
let clubTournamentNode = null;
let clubPlayers = {};

// ---------- Mảnh giao diện
function statusPill(m) {
  if (m.status === 'live') return '<span class="pill live">Đang đấu</span>';
  if (m.status === 'done') return m.score.confirmed ? '<span class="pill ok">Đã xác nhận</span>' : '<span class="pill">Kết thúc</span>';
  return '';
}

function side(m, n) {
  const code = m[`team${n}`];
  const name = code ? esc(nameOf(t, m.event, code)) : `<span class="tbd">${esc(m[`hint${n}`])}</span>`;
  const pts = m.status === 'pending' ? '–' : m.score[`s${n}`];
  return `<div class="side${m.winner === n ? ' win' : ''}"><span class="code">${esc(code ?? '')}</span><span class="name">${name}</span><span class="pts">${pts}</span></div>`;
}

// Tứ kết, bán kết, chung kết có nhãn và viền riêng để thấy mức độ quan trọng
const stageLabel = m => (m.stage === 'G' ? `<span>${esc(m.label)}</span>` : `<span class="stage-tag st-${m.stage}">${esc(m.label)}</span>`);

function matchCard(m, mine = false) {
  return `<article class="match ${m.status} stage-${m.stage}${mine ? ' mine' : ''}">
    <div class="match-meta"><span class="court-no">${esc(courtName(t, m.court))}</span><span class="ev">${esc(EVENTS[m.event].name)}</span>${stageLabel(m)}<span class="sp"></span>${statusPill(m)}</div>
    ${REF_NAME[assign[m.id]] ? `<div class="ref">Trọng tài: ${esc(REF_NAME[assign[m.id]])}</div>` : ''}
    ${side(m, 1)}${side(m, 2)}
    ${m.score?.forfeit && m[`team${m.score.forfeit.loser}`] ? `<p class="lock-note">${esc(m[`team${m.score.forfeit.loser}`])} bị xử thua: ${m.score.forfeit.reason === 'retired' ? 'bỏ cuộc giữa chừng' : 'vắng mặt / đến muộn'}</p>` : ''}
  </article>`;
}

function podiumCard(e) {
  const p = view.podium[e.id];
  if (!p.champion) return '';
  const n = c => esc(nameOf(t, e.id, c));
  return `<article class="podium"><h3>${esc(e.name)}</h3><ol>
    <li class="g1"><span>Vô địch</span>${n(p.champion)}</li>
    <li><span>Hạng nhì</span>${n(p.runnerUp)}</li>
    ${p.thirds.map(c => `<li><span>Đồng hạng ba</span>${n(c)}</li>`).join('')}
  </ol></article>`;
}

// Giá trị đã lưu có thể thuộc giải khác (vd 'MD' của giải cũ): rơi về nội dung đầu tiên
const validEventId = eventId => (EVENTS[eventId] ? eventId : t.events[0].id);

function chips(el, value, withAll, onPick) {
  const items = [...(withAll ? [['ALL', 'Tất cả']] : []), ...t.events.map(e => [e.id, e.name])];
  // Giải chỉ có một nội dung (Đôi tự do) thì không cần nút chọn
  el.hidden = items.length < 2;
  el.innerHTML = items.map(([id, n]) => `<button class="chip${id === value ? ' on' : ''}" data-v="${esc(id)}" aria-pressed="${id === value}">${esc(n)}</button>`).join('');
  el.onclick = ev => { const b = ev.target.closest('button'); if (b) onPick(b.dataset.v); };
}

// ---------- Các tab
// Bảng sân: mỗi sân hiện trận đang đấu, nếu không thì trận kế tiếp của sân đó
function courtTile(c) {
  const on = view.matches.filter(m => m.court === c).sort(byRoundCourt);
  const live = on.find(m => m.status === 'live');
  const next = on.find(m => m.status === 'pending');
  const m = live ?? next;
  const state = live ? 'live' : next ? 'next' : 'idle';
  const label = live ? 'Đang đấu' : next ? 'Trận tiếp theo' : 'Đã hết trận';
  return `<section class="court-tile ${state}">
    <header><h3>${esc(courtName(t, c))}</h3><span class="tile-state">${label}</span></header>
    ${m ? matchCard(m) : '<p class="empty">Sân này đã đánh xong.</p>'}
  </section>`;
}

function renderHome() {
  const live = view.matches.filter(m => m.status === 'live');
  const doneCount = view.matches.filter(m => m.status === 'done').length;
  const latest = view.matches.filter(m => m.status === 'done')
    .sort((a, b) => (b.score.updatedAt ?? 0) - (a.score.updatedAt ?? 0)).slice(0, 4);
  const podiums = t.events.map(podiumCard).join('');
  const courts = Object.keys(t.courtNames).map(Number);
  $('#view-home').innerHTML = `
    <div class="progress"><div class="bar"><i style="width:${(doneCount / t.matches.length) * 100}%"></i></div><span>${doneCount}/${t.matches.length} trận đã xong</span></div>
    ${podiums ? `<h2 class="sec">Kết quả chung cuộc</h2><div class="grid">${podiums}</div>` : ''}
    <h2 class="sec">Trên các sân ${live.length ? `<span class="count">${live.length} đang đấu</span>` : ''}</h2>
    <div class="court-board">${courts.map(courtTile).join('')}</div>
    ${latest.length ? `<h2 class="sec">Kết quả mới nhất</h2><div class="grid">${latest.map(m => matchCard(m)).join('')}</div>` : ''}
    <h2 class="sec">Thông tin giải</h2>
    <dl class="info">
      <div><dt>Ngày thi đấu</dt><dd>${esc(t.dateText)}</dd></div>
      <div><dt>Giờ</dt><dd>${esc(t.hours)}</dd></div>
      <div><dt>Địa điểm</dt><dd>${esc(t.venue)}, ${t.courts} sân</dd></div>
      <div><dt>Nội dung</dt><dd>${t.events.map(e => esc(e.name)).join(', ')}</dd></div>
      <div><dt>Thể thức</dt><dd>${esc(describeMatchFormat(t))}</dd></div>
    </dl>`;
}

function renderGroups() {
  state.grp = validEventId(state.grp);
  chips($('#groups-filter'), state.grp, false, v => { state.grp = v; save(storageKeyOf('grp'), v); renderGroups(); });
  const e = EVENTS[state.grp];
  const q = normalize(state.q.trim());
  const isMe = code => Boolean(q) && normalize(nameOf(t, e.id, code)).includes(q);
  const soDoiDiTiep = t.format?.advancePerGroup ?? 2;
  $('#groups-list').innerHTML = Object.values(view.standings[e.id]).map(g => {
    const started = g.remaining < g.total;
    const ms = view.matches.filter(m => m.event === e.id && m.stage === 'G' && m.group === g.group);
    return `<section class="group-block">
    <article class="table-card">
      <header><h3>Bảng ${esc(g.group)}</h3><span class="muted small">${g.done ? 'Đã đấu xong' : `Còn ${g.remaining}/${g.total} trận`}</span></header>
      <table>
        <thead><tr><th>#</th><th class="l">Cặp</th><th title="Số trận">Trận</th><th title="Thắng">T</th><th title="Thua">B</th><th title="Hiệu số">HS</th><th title="Điểm">Điểm</th></tr></thead>
        <tbody>${g.rows.map(r => `<tr class="${r.rank <= soDoiDiTiep && started ? 'q' : ''}${isMe(r.code) ? ' me' : ''}">
          <td>${r.rank}</td><td class="l"><span class="code">${esc(r.code)}</span> ${esc(nameOf(t, e.id, r.code))}</td>
          <td>${r.played}</td><td>${r.won}</td><td>${r.lost}</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td><td><b>${r.pts}</b></td></tr>`).join('')}</tbody>
      </table>
      ${g.needsTiebreak ? '<p class="note">Có đội bằng nhau mọi chỉ số, Ban tổ chức đang xác định thứ hạng.</p>' : ''}
    </article>
    <div class="grid group-matches">${ms.map(m => matchCard(m, isMe(m.t1) || isMe(m.t2))).join('')}</div>
  </section>`;
  }).join('')
    + `<p class="muted small">${esc(describeGroupRule(t))}</p>`;
}

function renderBracket() {
  state.bracket = validEventId(state.bracket);
  chips($('#bracket-filter'), state.bracket, false, v => { state.bracket = v; save(storageKeyOf('bracket'), v); renderBracket(); });
  const e = EVENTS[state.bracket];
  const ko = view.matches.filter(m => m.event === e.id && m.stage !== 'G');
  const cols = ['QF', 'SF', 'F'].map(s => ko.filter(m => m.stage === s)).filter(c => c.length);
  $('#bracket-list').innerHTML = `<div class="bracket">${cols.map(c => `
      <div class="col"><h3>${STAGE_TITLE[c[0].stage]}</h3><div class="slots">${c.map(m => matchCard(m)).join('')}</div></div>`).join('')}
    </div>${podiumCard(e)}`;
}

const isRegistrationOpen = () => tournamentMeta?.status === TOURNAMENT_STATUS.REGISTRATION;
const registerLinkHtml = label => `<a class="btn cta" href="${esc(pageHref('dangKy', { id: tournamentId }))}">${esc(label)}</a>`;

function registrationRowHtml(dong, index) {
  const levelHtml = dong.level
    ? `<span class="level-badge lv-${esc(dong.level)}" title="Trình do Ban tổ chức xếp">${esc(dong.slotText || dong.level)}</span>`
    : '<span class="pill">Chờ duyệt</span>';
  const invitedHtml = dong.isInvited ? ' <span class="tag-invited">BTC mời</span>' : '';
  const profileHtml = dong.playerId && dong.level
    ? `<a href="${esc(pageHref('vdv', { id: dong.playerId }))}">${esc(dong.name)}</a>` : esc(dong.name);
  return `<li class="reg-row"><span class="reg-no">${index + 1}</span>${avatarHtml(dong.playerId ?? dong.registrationId, dong.name, 'md')}
    <span class="reg-who"><b>${profileHtml}</b>${invitedHtml}<span class="muted small">${esc(dong.unit)}</span></span>${levelHtml}</li>`;
}

// Tab Danh sách: ai đã đăng ký, trình BTC xếp (nếu đã duyệt); người bị loại không hiện
function renderList() {
  if (isLegacy) return;
  const dsDong = buildRegistrationRows(clubTournamentNode, clubPlayers);
  const soDangKy = countActiveRegistrations(clubTournamentNode);
  const soDaXep = dsDong.filter(dong => dong.level).length;
  const capacity = tournamentMeta?.capacity;
  $('#view-list').innerHTML = `
    <h2 class="sec">Danh sách đăng ký <span class="count-plain">${soDangKy}${capacity ? `/${capacity}` : ''} người</span></h2>
    ${isRegistrationOpen() ? `<p class="list-cta">${registerLinkHtml('Đăng ký tham gia')}</p>` : ''}
    ${dsDong.length
    ? `<ol class="reg-list">${dsDong.map(registrationRowHtml).join('')}</ol>
       <p class="muted small">Đã xếp trình ${soDaXep} người. Trình A/B/C/D do Ban tổ chức xếp sau khi duyệt; số đi kèm là số bốc thăm trong nhóm.</p>`
    : stateBoxHtml('empty', 'Chưa có ai đăng ký giải này.')}`;
}

function render() {
  if (!t) return;
  renderHome(); renderGroups(); renderBracket(); renderList();
}

// Giải đang nhận đăng ký mà chưa ai mở tab cụ thể thì vào thẳng Danh sách
function defaultTab() {
  const isBeforePlay = [TOURNAMENT_STATUS.REGISTRATION, TOURNAMENT_STATUS.CLOSED].includes(tournamentMeta?.status);
  return !isLegacy && isBeforePlay ? 'list' : 'home';
}

function showTab() {
  const h = location.hash.slice(1);
  const tab = TABS.includes(h) ? h : OLD_TABS[h] ?? defaultTab();
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== `view-${tab}`; });
  document.querySelectorAll('.tabs a').forEach(a => {
    const on = a.getAttribute('href') === `#${tab}`;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

// Không vẽ được giải (sai mã, lỗi mạng…): ẩn tab, chỉ hiện hộp thông báo
function showPageState(html) {
  $('#page-state').innerHTML = html;
  $('#page-state').hidden = false;
  $('#tabs').hidden = true;
  document.querySelectorAll('.view').forEach(v => { v.hidden = true; });
}

function showContent() {
  $('#page-state').hidden = true;
  $('#tabs').hidden = false;
  $('#tab-list').hidden = isLegacy;
  showTab();
}

function setTournament(nextT) {
  t = nextT;
  EVENTS = Object.fromEntries(t.events.map(e => [e.id, e]));
}

// Giải cũ giữ đúng tiêu đề hero của trang cũ; giải CLB lấy tên giải
function renderHero(meta) {
  if (isLegacy) {
    $('#hero-kicker').textContent = 'Giải thể thao thường niên';
    $('#hero-title').innerHTML = 'Pickleball<br>EVNICT 2026';
    $('#hero-meta').innerHTML = [t.dateText, t.hours, `${t.venue}, ${t.courts} sân`].map(s => `<span>${esc(s)}</span>`).join('');
    $('#footer-note').textContent = 'Ban tổ chức Giải Pickleball EVNICT 2026';
    document.title = 'Pickleball EVNICT 2026';
    return;
  }
  $('#hero-kicker').textContent = `CLB Pickleball EVNICT · ${STATUS_LABELS[meta.status] ?? ''}`;
  $('#hero-title').textContent = meta.name;
  $('#hero-title').classList.add('title-long');
  $('#hero-meta').innerHTML = [meta.dateText, meta.hours, meta.venue].filter(Boolean).map(s => `<span>${esc(s)}</span>`).join('');
  $('#hero-actions').innerHTML = isRegistrationOpen() ? registerLinkHtml('Đăng ký tham gia') : '';
  $('#footer-note').textContent = `Ban tổ chức ${meta.name}`;
  document.title = `${meta.name} · CLB Pickleball EVNICT`;
}

const notFoundHtml = () => stateBoxHtml('empty', 'Không tìm thấy giải này. Có thể đường link bị sai hoặc giải chưa được công bố.', homeLinkHtml('Xem các giải của CLB'));

async function startLegacyTournament() {
  try {
    const [legacy, referees] = await Promise.all([
      loadLegacyTournament(),
      // Thiếu danh sách trọng tài thì chỉ mất dòng "Trọng tài", trang vẫn chạy
      fetch('data/referees.json', { cache: 'no-cache' }).then(phanHoi => phanHoi.json()).catch(() => []),
    ]);
    REF_NAME = Object.fromEntries(referees.map(r => [r.uid, r.name]));
    setTournament(legacy.t);
    tournamentMeta = legacy.meta;
    view = buildView(t);
    renderHero(legacy.meta);
    showContent();
    render();
  } catch (error) {
    console.error(error);
    showPageState(stateBoxHtml('error', 'Không tải được dữ liệu giải. Kiểm tra mạng rồi tải lại trang.', homeLinkHtml()));
    return;
  }
  // Vẽ ngay từ dữ liệu cố định, rồi mới nối Firebase lấy tỷ số
  const store = await connectStore({ texts: LEGACY_CONNECTION_TEXTS });
  store?.onData(d => { view = buildView(t, d.scores, d.overrides); assign = d.assign ?? {}; render(); });
}

function applyClubSnapshot(club) {
  const tournamentNode = club.tournaments?.[tournamentId];
  const meta = tournamentNode?.meta;
  if (!meta || meta.status === TOURNAMENT_STATUS.DRAFT) { t = null; showPageState(notFoundHtml()); return; }
  const nextT = buildClubTournamentT(meta, tournamentNode, club.players);
  if (!nextT) {
    t = null;
    showPageState(stateBoxHtml('error', 'Trang chưa hiển thị được thể thức của giải này. Ban tổ chức sẽ cập nhật.', homeLinkHtml()));
    return;
  }
  clubTournamentNode = tournamentNode;
  clubPlayers = club.players ?? {};
  tournamentMeta = meta;
  setTournament(nextT);
  view = buildView(t, tournamentNode.scores ?? {}, tournamentNode.overrides ?? {});
  renderHero(meta);
  showContent();
  render();
}

async function startClubTournament() {
  showPageState(stateBoxHtml('loading', 'Đang tải dữ liệu giải…'));
  let hasClubData = false;
  const store = await connectStore({
    onUnavailable: () => {
      if (hasClubData) return;
      showPageState(stateBoxHtml('error', 'Chưa tải được dữ liệu giải (mạng chậm hoặc bị chặn). Trang sẽ tự hiện khi kết nối được.', homeLinkHtml()));
    },
  });
  store?.onClub(club => { hasClubData = true; applyClubSnapshot(club); });
}

// ---------- Khởi động
setupSiteNav('giai');
const search = $('#search');
search.value = state.q;
search.addEventListener('input', () => { state.q = search.value; save('pb-q', state.q); renderGroups(); });
addEventListener('hashchange', showTab);

if (!tournamentId) {
  showPageState(notFoundHtml());
  connectStore();
} else if (isLegacy) {
  startLegacyTournament();
} else {
  startClubTournament();
}
