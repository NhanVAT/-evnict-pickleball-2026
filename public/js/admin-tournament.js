// Tab Giải đấu: sửa thông tin giải đang chọn, đổi trạng thái, tạo giải mới.
import { esc } from './util.js';
import { LEGACY_TOURNAMENT_ID } from './legacy.js';
import { TOURNAMENT_STATUS_LABELS, createTournament } from './admin-model.js';
import { elementById } from './admin-view.js';

const TEXT_FIELDS = ['name', 'date', 'dateText', 'venue', 'hours'];

export function createTournamentTab(ctx) {
  const tournamentForm = elementById('tournament-form');
  const createForm = elementById('create-form');
  elementById('status-select').innerHTML = Object.entries(TOURNAMENT_STATUS_LABELS)
    .map(([statusCode, statusLabel]) => `<option value="${statusCode}">${esc(statusLabel)}</option>`).join('');

  // Form đang sửa dở thì không đổ lại dữ liệu từ DB (có người đăng ký mới cũng không làm mất chữ đang gõ)
  let filledTournamentId = null;
  let isFormDirty = false;

  function fillForm(meta) {
    for (const fieldName of TEXT_FIELDS) tournamentForm.elements[fieldName].value = meta[fieldName] ?? '';
    tournamentForm.elements.capacity.value = meta.capacity ?? '';
    tournamentForm.elements.status.value = meta.status ?? 'draft';
    isFormDirty = false;
  }

  function render() {
    const tournament = ctx.currentTournament();
    tournamentForm.hidden = !tournament;
    elementById('tournament-facts').textContent = tournament
      ? `Mã giải: ${tournament.id} · Thể thức: ${tournament.meta.format} (32–34 VĐV, 4 bảng 7/8/9/10, Bảng 10 có 4–5 cặp) · Thứ tự hiển thị: ${tournament.meta.order ?? 0}`
      : '';
    if (!tournament) return;
    if (filledTournamentId !== tournament.id || !isFormDirty) fillForm(tournament.meta);
    filledTournamentId = tournament.id;
  }

  tournamentForm.addEventListener('input', () => { isFormDirty = true; });
  elementById('tournament-form-reset').addEventListener('click', () => {
    const tournament = ctx.currentTournament();
    if (tournament) fillForm(tournament.meta);
  });

  tournamentForm.addEventListener('submit', submitEvent => {
    submitEvent.preventDefault();
    const tournament = ctx.currentTournament();
    if (!tournament) return;
    const formElements = tournamentForm.elements;
    const updates = {};
    for (const fieldName of TEXT_FIELDS) updates[`tournaments/${tournament.id}/meta/${fieldName}`] = formElements[fieldName].value.trim();
    const capacity = Number(formElements.capacity.value);
    updates[`tournaments/${tournament.id}/meta/capacity`] = Number.isInteger(capacity) && capacity >= 0 ? capacity : 32;
    updates[`tournaments/${tournament.id}/meta/status`] = formElements.status.value;
    ctx.runWrite(submitEvent.submitter, async () => {
      if (updates[`tournaments/${tournament.id}/meta/name`].length < 2) throw new Error('Tên giải cần ít nhất 2 ký tự');
      await ctx.store.clubUpdate(updates);
      isFormDirty = false;
    }, 'Đã lưu thông tin giải');
  });

  createForm.addEventListener('submit', submitEvent => {
    submitEvent.preventDefault();
    let tournamentId = null;
    ctx.runWrite(submitEvent.submitter, async () => {
      const giaiMoi = createTournament(createForm.elements.name.value, ctx.state.club.tournaments, [LEGACY_TOURNAMENT_ID]);
      tournamentId = giaiMoi.tournamentId;
      await ctx.store.clubUpdate({ [`tournaments/${tournamentId}/meta`]: giaiMoi.meta });
    }, () => `Đã tạo giải (mã ${tournamentId}), đang ở trạng thái Nháp`).then(isSaved => {
      if (!isSaved) return;
      createForm.reset();
      ctx.selectTournament(tournamentId);
    });
  });

  return { render };
}
