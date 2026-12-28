// Tab Trình & bốc thăm: số thứ tự trong nhóm trình quyết định cặp và bảng (spec §3).
import { esc } from './util.js';
import { TTPM16_LEVELS, TTPM16_GROUPS, TTPM16_EVENT_ID, groupEntriesBySlot, slotLabel } from './tournament-builder.js';
import { drawEmptySlots, buildDrawUpdate, buildClearDrawUpdate } from './admin-model.js';
import { elementById, levelCountersHtml } from './admin-view.js';

export function createDrawTab(ctx) {
  const drawLevels = elementById('draw-levels');
  // Xoá bốc thăm cần bấm hai lần (không dùng window.confirm để chạy được cả trong WebView của Zalo)
  let isClearArmed = false;

  const playerOf = playerId => ctx.state.club.players[playerId] ?? {};

  function renderActions(tournament) {
    const soVdvDaCoSo = Object.values(tournament.entries).filter(entry => Number.isInteger(entry?.slot)).length;
    const clearControls = isClearArmed
      ? `<span class="confirm-text">Xoá số bốc thăm của ${soVdvDaCoSo} VĐV?</span><button type="button" class="danger-btn" data-act="clear-confirm">Xoá hết số bốc thăm</button><button type="button" data-act="clear-cancel">Không xoá</button>`
      : `<button type="button" data-act="clear-arm"${soVdvDaCoSo ? '' : ' disabled'}>Xoá bốc thăm</button>`;
    elementById('draw-actions').innerHTML = `<div class="a-actions"><button type="button" class="primary" data-act="draw-random">Bốc thăm ngẫu nhiên các ô còn trống</button>${clearControls}</div>`;
    const soTranDaNhap = Object.keys(tournament.scores).length;
    const warning = elementById('draw-warning');
    warning.hidden = !soTranDaNhap;
    warning.textContent = soTranDaNhap ? `Giải đã có tỷ số ${soTranDaNhap} trận: đổi số bốc thăm sẽ đổi cặp của các trận đã nhập.` : '';
  }

  function levelCardHtml(level, tournament, playerIdsBySlot) {
    const quota = tournament.t.drawLayout.levelQuota[level];
    const dsPlayerId = Object.keys(tournament.entries).filter(playerId => tournament.entries[playerId].level === level)
      .sort((a, b) => (tournament.entries[a].slot ?? 99) - (tournament.entries[b].slot ?? 99) || String(playerOf(a).name).localeCompare(String(playerOf(b).name), 'vi'));
    const rowsHtml = dsPlayerId.map(playerId => {
      const slot = tournament.entries[playerId].slot;
      const dsTrungO = Number.isInteger(slot) ? (playerIdsBySlot[slotLabel(level, slot)] ?? []).filter(otherId => otherId !== playerId) : [];
      const isDuplicate = dsTrungO.length > 0;
      const slotOptions = ['<option value="">—</option>', ...Array.from({ length: quota }, (_, index) => index + 1)
        .map(soO => `<option value="${soO}"${soO === slot ? ' selected' : ''}>${level}${soO}</option>`)].join('');
      const duplicateNote = isDuplicate ? `<small class="dup-note">Trùng ô ${level}${slot} với ${dsTrungO.map(otherId => esc(playerOf(otherId).name ?? otherId)).join(', ')}</small>` : '';
      return `<li class="draw-row${isDuplicate ? ' is-duplicate' : ''}" data-player-id="${esc(playerId)}">
        <span class="draw-name"><b>${esc(playerOf(playerId).name ?? playerId)}</b> <span class="muted small">${esc(playerOf(playerId).unit ?? '')}</span>${duplicateNote}</span>
        <select data-act="slot" aria-label="Số bốc thăm">${slotOptions}</select></li>`;
    }).join('');
    const soVdvThua = dsPlayerId.length - quota;
    const excessNote = soVdvThua > 0 ? `<p class="dup-note">Dư ${soVdvThua} người so với ${quota} ô: chuyển trình hoặc huỷ nhận bớt ở tab Đăng ký.</p>` : '';
    return `<article class="table-card draw-level"><header><h3>Nhóm ${level}</h3><span class="muted small">${dsPlayerId.length}/${quota} người · ô ${level}1–${level}${quota}</span></header>
      ${excessNote}${dsPlayerId.length ? `<ol class="draw-list">${rowsHtml}</ol>` : '<p class="muted small draw-empty">Chưa nhận ai vào nhóm này.</p>'}</article>`;
  }

  // Xem trước đúng như buildTtpm16 ghép: tên đội theo ô, ô chưa có người hiện nhãn ô
  function renderPreview(tournament) {
    const teamNames = tournament.t.events[0].teams;
    elementById('draw-preview').innerHTML = TTPM16_GROUPS.map(group => {
      const dsMaDoi = tournament.t.events[0].groups[group];
      return `<article class="table-card preview-group"><header><h3>Bảng ${group}</h3><span class="muted small">${esc(tournament.t.courtNames[group])}</span></header>
        <ol class="preview-list">${dsMaDoi.map(teamCode => {
    const dsPlayerId = tournament.t.teamPlayers[TTPM16_EVENT_ID][teamCode];
    const isComplete = dsPlayerId.every(Boolean);
    return `<li class="${isComplete ? '' : 'is-incomplete'}"><span class="code">${teamCode}</span> <span class="slot-pair">${tournament.t.drawLayout.teamSlots[teamCode].join('–')}</span> ${esc(teamNames[teamCode].join(' – '))}</li>`;
  }).join('')}</ol></article>`;
    }).join('');
  }

  function render() {
    const tournament = ctx.currentTournament();
    elementById('draw-counters').innerHTML = levelCountersHtml(tournament.entries);
    renderActions(tournament);
    const playerIdsBySlot = groupEntriesBySlot(tournament.entries, tournament.t.drawLayout.levelQuota);
    drawLevels.innerHTML = TTPM16_LEVELS.map(level => levelCardHtml(level, tournament, playerIdsBySlot)).join('');
    renderPreview(tournament);
  }

  function drawRandomly(triggerButton) {
    const tournament = ctx.currentTournament();
    const { slotTheoPlayerId, dsPlayerIdThieuO } = drawEmptySlots(tournament.entries);
    const soOMoi = Object.keys(slotTheoPlayerId).length;
    if (!soOMoi) {
      ctx.showToast(dsPlayerIdThieuO.length ? `Không còn ô trống cho ${dsPlayerIdThieuO.length} VĐV dư` : 'Mọi VĐV đã có số bốc thăm');
      return;
    }
    const thieuOText = dsPlayerIdThieuO.length ? `; ${dsPlayerIdThieuO.length} VĐV dư chưa có ô` : '';
    ctx.runWrite(triggerButton, () => ctx.store.clubUpdate(buildDrawUpdate(tournament.id, slotTheoPlayerId)), `Đã bốc thăm ${soOMoi} ô${thieuOText}`);
  }

  elementById('view-boc-tham').addEventListener('click', clickEvent => {
    const actionButton = clickEvent.target.closest('button[data-act]');
    if (!actionButton) return;
    const action = actionButton.dataset.act;
    if (action === 'draw-random') { isClearArmed = false; drawRandomly(actionButton); return; }
    if (action === 'clear-arm') { isClearArmed = true; render(); return; }
    if (action === 'clear-cancel') { isClearArmed = false; render(); return; }
    if (action === 'clear-confirm') {
      isClearArmed = false;
      const tournament = ctx.currentTournament();
      ctx.runWrite(actionButton, () => ctx.store.clubUpdate(buildClearDrawUpdate(tournament.id, tournament.entries)), 'Đã xoá toàn bộ số bốc thăm');
    }
  });

  elementById('view-boc-tham').addEventListener('change', changeEvent => {
    const slotSelect = changeEvent.target.closest('select[data-act="slot"]');
    if (!slotSelect) return;
    const tournament = ctx.currentTournament();
    const playerId = slotSelect.closest('[data-player-id]').dataset.playerId;
    const slot = slotSelect.value ? Number(slotSelect.value) : null;
    ctx.runWrite(slotSelect, () => ctx.store.clubUpdate({ [`tournaments/${tournament.id}/entries/${playerId}/slot`]: slot }),
      slot ? `${playerOf(playerId).name ?? playerId}: ô ${tournament.entries[playerId].level}${slot}` : 'Đã bỏ số bốc thăm');
  });

  return { render };
}
