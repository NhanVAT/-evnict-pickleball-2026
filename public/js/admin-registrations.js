// Tab Đăng ký: nhận (gắn VĐV có sẵn hoặc tạo mới) + chọn trình, loại, huỷ nhận, đổi trình; thêm VĐV BTC mời.
// Mỗi thao tác là một store.clubUpdate để review, players, entries không bao giờ lệch nhau.
import { esc } from './util.js';
import {
  REVIEW_STATUS, PLAYER_CHOICE_KIND, buildPlayerChoices, buildPlayerRecord, buildAcceptRegistrationUpdate,
  buildAddInvitedPlayerUpdate, buildRejectRegistrationUpdate, buildUndoAcceptUpdate, buildChangeLevelUpdate,
} from './admin-model.js';
import { elementById, levelOptionsHtml, genderLabelOf, formatRegistrationTime, levelCountersHtml } from './admin-view.js';

const CHOICE_KIND_TEXT = {
  [PLAYER_CHOICE_KIND.CLUB]: 'VĐV trong CLB',
  [PLAYER_CHOICE_KIND.LEGACY]: 'VĐV giải EVNICT 2026, ghi vào CLB để nối lịch sử',
  [PLAYER_CHOICE_KIND.NEW]: 'Tạo VĐV mới',
};

export function createRegistrationsTab(ctx) {
  const registrationsList = elementById('registrations-list');
  const invitedList = elementById('invited-list');
  const inviteForm = elementById('invite-form');
  registrationsList.dataset.rerender = '';
  elementById('invite-level').innerHTML = levelOptionsHtml('', 'Chọn trình');

  // Trạng thái giao diện giữ qua các lần vẽ lại (dữ liệu Firebase về liên tục)
  let openRegistrationId = null;
  let acceptDraft = { playerId: null, level: '' };
  let armedUndoKey = null;
  let invitePlayerId = null;

  const legacyPlayers = () => ctx.state.legacy?.players ?? {};
  const choicesFor = name => buildPlayerChoices(name, ctx.state.club.players, legacyPlayers());

  const playerNameOf = playerId => ctx.state.club.players[playerId]?.name ?? playerId;

  // Lựa chọn mặc định: VĐV đã chọn sẵn lúc đăng ký (nếu có), rồi gợi ý đầu tiên chưa có trong giải.
  // Giữ theo playerId chứ không theo vị trí, vì danh sách gợi ý có thể đổi khi dữ liệu mới về.
  function defaultChoicePlayerId(dsLuaChon, registration, entries) {
    const luaChonDaChon = dsLuaChon.find(luaChon => luaChon.playerId === registration?.playerId && !entries[luaChon.playerId]);
    return (luaChonDaChon ?? dsLuaChon.find(luaChon => !entries[luaChon.playerId]) ?? dsLuaChon[0])?.playerId ?? null;
  }

  function choicesHtml(dsLuaChon, selectedPlayerId, entries, radioName) {
    return `<fieldset class="choice-list"><legend>Gắn với VĐV</legend>${dsLuaChon.map(luaChon => {
      const isInTournament = Boolean(entries[luaChon.playerId]);
      const unitText = luaChon.unit ? ` · ${esc(luaChon.unit)}` : '';
      return `<label class="choice${isInTournament ? ' is-taken' : ''}"><input type="radio" name="${radioName}" value="${esc(luaChon.playerId)}"${luaChon.playerId === selectedPlayerId ? ' checked' : ''}${isInTournament ? ' disabled' : ''}>
        <span><b>${esc(luaChon.name)}</b>${unitText} <span class="muted small">(${CHOICE_KIND_TEXT[luaChon.kind]} · mã ${esc(luaChon.playerId)}${isInTournament ? ' · đã có trong giải' : ''})</span></span></label>`;
    }).join('')}</fieldset>`;
  }

  function acceptPanelHtml(registrationId, registration, entries) {
    const dsLuaChon = choicesFor(registration.name);
    return `<tr class="accept-row" data-registration-id="${esc(registrationId)}"><td colspan="8">
      <div class="accept-panel">
        ${choicesHtml(dsLuaChon, acceptDraft.playerId, entries, 'accept-choice')}
        <label class="inline-field">Trình BTC xếp <select data-act="accept-level">${levelOptionsHtml(acceptDraft.level, 'Chọn trình')}</select></label>
        <div class="a-actions"><button type="button" class="primary" data-act="accept-confirm">Nhận vào giải</button><button type="button" data-act="accept-cancel">Huỷ</button></div>
      </div></td></tr>`;
  }

  function reviewCellHtml(registrationId, review, entries) {
    if (review?.status === REVIEW_STATUS.REJECTED) {
      return '<span class="pill">Đã loại</span> <button type="button" class="link-btn" data-act="unreject">Bỏ loại</button>';
    }
    if (review?.status === REVIEW_STATUS.ACCEPTED) {
      const entry = entries[review.playerId];
      const undoKey = `registration:${registrationId}`;
      const levelSelect = entry ? `<select data-act="change-level" aria-label="Trình">${levelOptionsHtml(entry.level)}</select>` : '<span class="pill">Thiếu trình</span>';
      return `<span class="pill ok">Đã nhận</span> <span class="small">${esc(playerNameOf(review.playerId))}</span> ${levelSelect}
        <button type="button" class="link-btn danger" data-act="undo" data-undo-key="${esc(undoKey)}">${armedUndoKey === undoKey ? 'Bấm lần nữa để huỷ nhận' : 'Huỷ nhận'}</button>`;
    }
    return `<span class="pill live-static">Chờ duyệt</span> <button type="button" class="primary small-btn" data-act="accept-open">Nhận…</button>
      <button type="button" class="small-btn" data-act="reject">Loại</button>`;
  }

  function renderRegistrations(tournament) {
    const dsDangKy = Object.entries(tournament.registrations).sort(([, a], [, b]) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
    if (!dsDangKy.length) {
      registrationsList.innerHTML = '<p class="empty">Chưa có ai đăng ký giải này.</p>';
      return;
    }
    const rowsHtml = dsDangKy.map(([registrationId, registration], index) => {
      const review = tournament.review[registrationId];
      const rowState = review?.status ?? 'pending';
      const rowHtml = `<tr class="registration-row is-${rowState}" data-registration-id="${esc(registrationId)}">
        <td>${index + 1}</td><td class="nowrap">${esc(formatRegistrationTime(registration.createdAt))}</td>
        <td class="l"><b>${esc(registration.name)}</b></td><td class="l">${esc(registration.unit)}</td>
        <td>${esc(genderLabelOf(registration.gender))}</td><td>${esc(registration.selfLevel || '?')}</td>
        <td class="l small note-cell">${esc(registration.note ?? '')}</td>
        <td class="l review-cell">${reviewCellHtml(registrationId, review, tournament.entries)}</td></tr>`;
      return rowHtml + (openRegistrationId === registrationId && !review ? acceptPanelHtml(registrationId, registration, tournament.entries) : '');
    }).join('');
    registrationsList.innerHTML = `<div class="table-scroll"><table class="club-table registrations-table">
      <thead><tr><th>#</th><th>Lúc</th><th class="l">Họ tên</th><th class="l">Phòng / đơn vị</th><th>Giới</th><th title="Trình tự đánh giá">Tự xếp</th><th class="l">Ghi chú</th><th class="l">Duyệt</th></tr></thead>
      <tbody>${rowsHtml}</tbody></table></div>`;
  }

  // VĐV có entry nhưng không đến từ đăng ký nào đã nhận: BTC mời thêm
  function renderInvited(tournament) {
    const playerIdTuDangKy = new Set(Object.values(tournament.review).filter(review => review?.status === REVIEW_STATUS.ACCEPTED).map(review => review.playerId));
    const dsPlayerIdMoi = Object.keys(tournament.entries).filter(playerId => !playerIdTuDangKy.has(playerId))
      .sort((a, b) => playerNameOf(a).localeCompare(playerNameOf(b), 'vi'));
    invitedList.innerHTML = dsPlayerIdMoi.length ? `<div class="table-scroll"><table class="club-table">
      <thead><tr><th class="l">Họ tên</th><th class="l">Phòng / đơn vị</th><th>Trình</th><th class="l"></th></tr></thead>
      <tbody>${dsPlayerIdMoi.map(playerId => {
    const undoKey = `invited:${playerId}`;
    return `<tr data-player-id="${esc(playerId)}"><td class="l"><b>${esc(playerNameOf(playerId))}</b></td><td class="l">${esc(ctx.state.club.players[playerId]?.unit ?? '')}</td>
          <td><select data-act="change-level" aria-label="Trình">${levelOptionsHtml(tournament.entries[playerId].level)}</select></td>
          <td class="l"><button type="button" class="link-btn danger" data-act="undo" data-undo-key="${esc(undoKey)}">${armedUndoKey === undoKey ? 'Bấm lần nữa để bỏ khỏi giải' : 'Bỏ khỏi giải'}</button></td></tr>`;
  }).join('')}</tbody></table></div>` : '<p class="muted small">Chưa có VĐV nào được mời bổ sung.</p>';
  }

  function renderInviteChoices(tournament) {
    const name = inviteForm.elements.name.value;
    const container = elementById('invite-choices');
    if (name.trim().length < 2) { container.innerHTML = ''; return; }
    const dsLuaChon = choicesFor(name);
    const isChoiceStillValid = dsLuaChon.some(luaChon => luaChon.playerId === invitePlayerId && !tournament.entries[invitePlayerId]);
    if (!isChoiceStillValid) invitePlayerId = defaultChoicePlayerId(dsLuaChon, null, tournament.entries);
    container.innerHTML = choicesHtml(dsLuaChon, invitePlayerId, tournament.entries, 'invite-choice');
  }

  function render() {
    const tournament = ctx.currentTournament();
    const dsReview = Object.values(tournament.review);
    const soChoDuyet = Object.keys(tournament.registrations).filter(registrationId => !tournament.review[registrationId]).length;
    const soDaLoai = dsReview.filter(review => review?.status === REVIEW_STATUS.REJECTED).length;
    elementById('registration-counters').innerHTML = levelCountersHtml(tournament.entries,
      `<span class="level-total">Đăng ký <b>${Object.keys(tournament.registrations).length}</b> · chờ duyệt <b>${soChoDuyet}</b> · đã loại <b>${soDaLoai}</b></span>`);
    renderRegistrations(tournament);
    renderInvited(tournament);
    renderInviteChoices(tournament);
  }

  function newPlayerFor(luaChon, nguonThongTin) {
    if (luaChon.kind === PLAYER_CHOICE_KIND.CLUB) return null;
    return buildPlayerRecord(nguonThongTin, ctx.store.serverTimestamp());
  }

  function acceptRegistration(triggerButton, registrationId) {
    const tournament = ctx.currentTournament();
    const registration = tournament.registrations[registrationId];
    const luaChon = choicesFor(registration.name).find(goiY => goiY.playerId === acceptDraft.playerId);
    ctx.runWrite(triggerButton, () => ctx.store.clubUpdate(buildAcceptRegistrationUpdate({
      tournamentId: tournament.id, registrationId, playerId: luaChon?.playerId, level: acceptDraft.level,
      newPlayer: luaChon ? newPlayerFor(luaChon, registration) : null, entries: tournament.entries,
    })), `Đã nhận ${registration.name} vào nhóm ${acceptDraft.level}`).then(isSaved => {
      if (isSaved) openRegistrationId = null;
      render();
    });
  }

  function undoEntry(triggerButton, undoKey) {
    if (armedUndoKey !== undoKey) { armedUndoKey = undoKey; render(); return; }
    armedUndoKey = null;
    const tournament = ctx.currentTournament();
    const [loaiDong, khoa] = undoKey.split(/:(.*)/s);
    const registrationId = loaiDong === 'registration' ? khoa : null;
    const playerId = registrationId ? tournament.review[registrationId]?.playerId : khoa;
    ctx.runWrite(triggerButton, () => ctx.store.clubUpdate(buildUndoAcceptUpdate(tournament.id, registrationId, playerId)), 'Đã bỏ VĐV khỏi danh sách giải');
  }

  elementById('view-dang-ky').addEventListener('click', clickEvent => {
    const actionButton = clickEvent.target.closest('button[data-act]');
    if (!actionButton) return;
    const action = actionButton.dataset.act;
    const registrationId = actionButton.closest('[data-registration-id]')?.dataset.registrationId;
    const tournament = ctx.currentTournament();
    if (action !== 'undo') armedUndoKey = null;
    if (action === 'accept-open') {
      const registration = tournament.registrations[registrationId];
      openRegistrationId = registrationId;
      acceptDraft = { playerId: defaultChoicePlayerId(choicesFor(registration.name), registration, tournament.entries), level: registration.selfLevel || '' };
      render();
    } else if (action === 'accept-cancel') {
      openRegistrationId = null;
      render();
    } else if (action === 'accept-confirm') {
      acceptRegistration(actionButton, registrationId);
    } else if (action === 'reject') {
      ctx.runWrite(actionButton, () => ctx.store.clubUpdate(buildRejectRegistrationUpdate(tournament.id, registrationId)), 'Đã loại đăng ký');
    } else if (action === 'unreject') {
      ctx.runWrite(actionButton, () => ctx.store.clubUpdate({ [`tournaments/${tournament.id}/review/${registrationId}`]: null }), 'Đã đưa về chờ duyệt');
    } else if (action === 'undo') {
      undoEntry(actionButton, actionButton.dataset.undoKey);
    }
  });

  elementById('view-dang-ky').addEventListener('change', changeEvent => {
    const target = changeEvent.target;
    const tournament = ctx.currentTournament();
    if (target.name === 'accept-choice') acceptDraft.playerId = target.value;
    else if (target.name === 'invite-choice') invitePlayerId = target.value;
    else if (target.dataset.act === 'accept-level') acceptDraft.level = target.value;
    else if (target.dataset.act === 'change-level') {
      const registrationId = target.closest('[data-registration-id]')?.dataset.registrationId;
      const playerId = registrationId ? tournament.review[registrationId]?.playerId : target.closest('[data-player-id]')?.dataset.playerId;
      if (!playerId || tournament.entries[playerId]?.level === target.value) return;
      ctx.runWrite(target, () => ctx.store.clubUpdate(buildChangeLevelUpdate(tournament.id, playerId, target.value)),
        `Đã chuyển ${playerNameOf(playerId)} sang nhóm ${target.value} (số bốc thăm cũ đã bỏ)`);
    }
  });

  inviteForm.elements.name.addEventListener('input', () => {
    invitePlayerId = null;
    const tournament = ctx.currentTournament();
    if (tournament) renderInviteChoices(tournament);
  });

  inviteForm.addEventListener('submit', submitEvent => {
    submitEvent.preventDefault();
    const tournament = ctx.currentTournament();
    const formElements = inviteForm.elements;
    const thongTinVdv = { name: formElements.name.value, unit: formElements.unit.value, gender: formElements.gender.value };
    const luaChon = choicesFor(thongTinVdv.name).find(goiY => goiY.playerId === invitePlayerId);
    const level = formElements.level.value;
    ctx.runWrite(submitEvent.submitter, () => ctx.store.clubUpdate(buildAddInvitedPlayerUpdate({
      tournamentId: tournament.id, playerId: luaChon?.playerId, level,
      newPlayer: luaChon ? newPlayerFor(luaChon, thongTinVdv) : null, entries: tournament.entries,
    })), `Đã thêm ${thongTinVdv.name.trim()} vào nhóm ${level}`).then(isSaved => {
      if (!isSaved) return;
      inviteForm.reset();
      invitePlayerId = null;
      render();
    });
  });

  return { render };
}
