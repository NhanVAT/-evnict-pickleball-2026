// Tab Tỷ số bảng / Nhánh đấu: BTC nhập toàn bộ tỷ số (giải CLB không có trọng tài).
// Cách bấm giữ như admin giải EVNICT 2026: Bắt đầu → +/− từng điểm → Kết thúc; Xử thua theo điều lệ.
// Khác giải cũ: luật kết thúc lấy từ thể thức giải (ttpm16: vòng bảng chạm 11, BK/CK chạm 11 cách 2).
import { nameOf, forfeitScore, scoringRuleOf, formatOf } from './engine.js';
import { esc, courtName } from './util.js';
import { playerIdsOfTeam } from './club-points.js';
import { checkFinishScore } from './admin-model.js';
import { elementById } from './admin-view.js';

const STAGE_TITLES = { QF: 'Tứ kết', SF: 'Bán kết', F: 'Chung kết' };
const FORFEIT_REASON_TEXT = { absent: 'vắng mặt / đến muộn', retired: 'bỏ cuộc giữa chừng' };
const MAX_POINTS = 99;

export function createScoresTab(ctx) {
  // Trạng thái giao diện giữ qua các lần vẽ lại
  let armedClearMatchId = null;
  let forfeitOpenMatchId = null;
  const tieDraftsByGroup = new Map();

  // Ô chưa bốc thăm thì chưa có đủ 4 VĐV: chưa cho bắt đầu để điểm CLB không ghi nhầm người
  const isLineupComplete = (tournament, match) => [match.team1, match.team2]
    .every(teamCode => teamCode && playerIdsOfTeam(tournament.t, match.event, teamCode).every(Boolean));

  function statusPillHtml(match) {
    if (match.status === 'live') return '<span class="pill live">Đang đấu</span>';
    return match.status === 'done' ? '<span class="pill ok">Đã xong</span>' : '';
  }

  function forfeitLineHtml(match) {
    const forfeit = match.score?.forfeit;
    const teamCode = forfeit && match[`team${forfeit.loser}`];
    return teamCode ? `<p class="lock-note">${esc(teamCode)} bị xử thua: ${FORFEIT_REASON_TEXT[forfeit.reason] ?? ''}</p>` : '';
  }

  // Bỏ cuộc chỉ có khi trận đang đấu (đội bỏ cuộc giữ điểm đã có)
  function forfeitPanelHtml(match) {
    const forfeitButton = (side, reason, text) => `<button type="button" data-act="forfeit" data-loser="${side}" data-reason="${reason}">${esc(match[`team${side}`])} ${text}</button>`;
    return `<div class="ff"><p>Đội nào bị xử thua?</p>
      ${[1, 2].map(side => forfeitButton(side, 'absent', 'vắng mặt') + (match.status === 'live' ? forfeitButton(side, 'retired', 'bỏ cuộc') : '')).join('')}
      <button type="button" data-act="forfeit-cancel" class="ghost">Huỷ</button></div>`;
  }

  function actionsHtml(tournament, match, isReady) {
    const score = match.score ?? { s1: 0, s2: 0 };
    const clearButton = `<button type="button" data-act="clear" class="ghost">${armedClearMatchId === match.id ? 'Bấm lần nữa để xoá' : 'Xoá tỷ số'}</button>`;
    const forfeitButton = isReady ? '<button type="button" data-act="forfeit-open">Xử thua…</button>' : '';
    if (forfeitOpenMatchId === match.id) return forfeitPanelHtml(match);
    if (match.status === 'pending') {
      const isLineupOk = isLineupComplete(tournament, match);
      const startTitle = !isReady ? '' : isLineupOk ? '' : ' title="Chưa bốc thăm đủ VĐV cho hai đội"';
      return `<button type="button" data-act="start" class="primary"${isReady && isLineupOk ? '' : ' disabled'}${startTitle}>Bắt đầu trận</button>${forfeitButton}`;
    }
    if (match.status === 'live') {
      const { isFinishable, lyDo } = checkFinishScore(score, scoringRuleOf(tournament.t.format, match.stage));
      const finishButton = `<button type="button" data-act="finish" class="primary"${isFinishable ? '' : ` disabled title="${esc(lyDo)}"`}>Kết thúc trận</button>`;
      const reasonNote = isFinishable ? '' : `<span class="finish-reason">${esc(lyDo)}</span>`;
      return `${finishButton}${forfeitButton}${clearButton}${reasonNote}`;
    }
    return `<button type="button" data-act="reopen">Sửa lại</button>${clearButton}`;
  }

  function matchCardHtml(tournament, match) {
    const tournamentDefinition = tournament.t;
    const isReady = Boolean(match.team1 && match.team2);
    const score = match.score ?? { s1: 0, s2: 0 };
    const isLocked = !isReady || match.status !== 'live';
    const rule = scoringRuleOf(tournamentDefinition.format, match.stage);
    const sideHtml = side => {
      const teamCode = match[`team${side}`];
      const teamName = teamCode ? `<span class="code">${esc(teamCode)}</span> ${esc(nameOf(tournamentDefinition, match.event, teamCode))}` : `<span class="tbd">${esc(match[`hint${side}`])}</span>`;
      return `<div class="a-side${match.winner === side ? ' win' : ''}"><div class="a-name">${teamName}</div>
        <div class="stepper"><button type="button" data-act="dec" data-side="${side}"${isLocked ? ' disabled' : ''} aria-label="Trừ 1 điểm">−</button>
        <output>${score[`s${side}`]}</output>
        <button type="button" data-act="inc" data-side="${side}"${isLocked ? ' disabled' : ''} aria-label="Cộng 1 điểm">+</button></div></div>`;
    };
    const stageLabel = match.stage === 'G' ? `<span>${esc(match.label)}</span>` : `<span class="stage-tag st-${match.stage}">${esc(match.label)}</span>`;
    const ruleText = `Chạm ${rule.target}${rule.winMargin > 1 ? `, cách ${rule.winMargin}` : ', không cần cách 2'}`;
    return `<article class="a-match ${match.status} stage-${match.stage}" data-match-id="${esc(match.id)}">
      <div class="match-meta"><span class="court-no">${esc(courtName(tournamentDefinition, match.court))}</span>${stageLabel}<span class="sp"></span>${statusPillHtml(match)}</div>
      <div class="when">Lượt ${match.round}, dự kiến ${esc(tournamentDefinition.rounds[match.round] ?? '')} · ${ruleText}</div>
      ${sideHtml(1)}${sideHtml(2)}
      ${forfeitLineHtml(match)}
      <div class="a-actions">${actionsHtml(tournament, match, isReady)}</div>
    </article>`;
  }

  function standingsTableHtml(tournament, eventId, standing) {
    const { advancePerGroup } = formatOf(tournament.t);
    const hasStarted = standing.remaining < standing.total;
    return `<article class="table-card">
      <header><h3>Bảng ${esc(standing.group)}</h3><span class="muted small">${standing.done ? 'Đã đấu xong' : `Còn ${standing.remaining}/${standing.total} trận`}</span></header>
      <table>
        <thead><tr><th>#</th><th class="l">Cặp</th><th title="Số trận">Trận</th><th title="Thắng">T</th><th title="Thua">B</th><th title="Hiệu số">HS</th><th title="Điểm">Điểm</th></tr></thead>
        <tbody>${standing.rows.map(row => `<tr class="${row.rank <= advancePerGroup && hasStarted ? 'q' : ''}">
          <td>${row.rank}</td><td class="l"><span class="code">${esc(row.code)}</span> ${esc(nameOf(tournament.t, eventId, row.code))}</td>
          <td>${row.played}</td><td>${row.won}</td><td>${row.lost}</td><td>${row.diff > 0 ? '+' : ''}${row.diff}</td><td><b>${row.pts}</b></td></tr>`).join('')}</tbody>
      </table>
      ${standing.needsTiebreak ? '<p class="note">Bằng mọi chỉ số, vòng loại trực tiếp đang chờ BTC chốt thứ tự ở mục Xử lý bằng điểm.</p>' : ''}
    </article>`;
  }

  // Chỉ hiện khi thật sự cần BTC chốt (needsTiebreak) hoặc đã chốt (để bỏ chốt được)
  function renderTies(tournament) {
    const dsBangCanChot = [];
    for (const ev of tournament.t.events) {
      for (const standing of Object.values(tournament.view.standings[ev.id])) {
        if (standing.needsTiebreak || standing.overridden) dsBangCanChot.push([ev, standing]);
      }
    }
    elementById('ties').hidden = !dsBangCanChot.length;
    elementById('ties-list').innerHTML = dsBangCanChot.map(([ev, standing]) => {
      const badge = standing.overridden ? '<span class="pill">BTC đã chốt</span>' : '<span class="pill live">Bằng mọi chỉ số, chờ BTC chốt (bốc thăm)</span>';
      const draftOrder = tieDraftsByGroup.get(`${ev.id}/${standing.group}`);
      const dsDong = draftOrder ? draftOrder.map(teamCode => standing.rows.find(row => row.code === teamCode)) : standing.rows;
      return `<article class="tie" data-event-id="${esc(ev.id)}" data-group="${esc(standing.group)}">
        <h3>Bảng ${esc(standing.group)} ${badge}${draftOrder ? '<span class="pill live">Chưa lưu</span>' : ''}</h3>
        <ol>${dsDong.map(row => `<li data-code="${esc(row.code)}"><span class="code">${esc(row.code)}</span>
          <span class="a-name">${esc(nameOf(tournament.t, ev.id, row.code))}<small>${row.pts} điểm, hiệu số ${row.diff > 0 ? '+' : ''}${row.diff}, ghi ${row.pf}</small></span>
          <button type="button" data-act="up" aria-label="Đưa lên">↑</button><button type="button" data-act="down" aria-label="Đưa xuống">↓</button></li>`).join('')}</ol>
        <div class="a-actions"><button type="button" data-act="save-order" class="primary">Chốt thứ tự này</button>${standing.overridden ? '<button type="button" data-act="reset-order" class="ghost">Bỏ chốt, tính tự động</button>' : ''}</div>
      </article>`;
    }).join('');
  }

  function renderScoresWarning(tournament) {
    const soVdvChuaCoO = Object.values(tournament.entries).filter(entry => !Number.isInteger(entry?.slot)).length;
    const soVdvDaNhan = Object.keys(tournament.entries).length;
    const warning = elementById('scores-warning');
    const soO = Object.values(tournament.t.drawLayout.levelQuota).reduce((tong, quota) => tong + quota, 0);
    const message = soVdvDaNhan < soO ? `Mới nhận ${soVdvDaNhan}/${soO} VĐV. Trận chỉ bắt đầu được khi hai đội đã có đủ người.`
      : soVdvChuaCoO ? `Còn ${soVdvChuaCoO} VĐV chưa có số bốc thăm (tab Trình & bốc thăm).` : '';
    warning.hidden = !message;
    warning.textContent = message;
  }

  function renderGroups() {
    const tournament = ctx.currentTournament();
    renderScoresWarning(tournament);
    renderTies(tournament);
    elementById('groups-list').innerHTML = tournament.t.events.map(ev => Object.values(tournament.view.standings[ev.id]).map(standing => {
      const dsTran = tournament.view.matches.filter(match => match.event === ev.id && match.stage === 'G' && match.group === standing.group);
      return `<section class="group-block">${standingsTableHtml(tournament, ev.id, standing)}
        <div class="grid group-matches">${dsTran.map(match => matchCardHtml(tournament, match)).join('')}</div></section>`;
    }).join('')).join('');
  }

  function podiumHtml(tournament, eventId) {
    const podium = tournament.view.podium[eventId];
    if (!podium.champion) return '';
    const teamName = teamCode => esc(nameOf(tournament.t, eventId, teamCode));
    return `<section class="podium"><h3>Kết quả chung cuộc</h3><ol>
      <li><span>Vô địch</span><b class="g1">${teamName(podium.champion)}</b></li>
      <li><span>Hạng Nhì</span>${teamName(podium.runnerUp)}</li>
      ${podium.thirds.length ? `<li><span>Đồng hạng Ba</span>${podium.thirds.map(teamName).join('<br>')}</li>` : ''}
    </ol></section>`;
  }

  function renderBracket() {
    const tournament = ctx.currentTournament();
    elementById('bracket-list').innerHTML = tournament.t.events.map(ev => {
      const dsTranLoai = tournament.view.matches.filter(match => match.event === ev.id && match.stage !== 'G');
      const dsCot = ['QF', 'SF', 'F'].map(stage => dsTranLoai.filter(match => match.stage === stage)).filter(dsTranVong => dsTranVong.length);
      return `<div class="bracket">${dsCot.map(dsTranVong => `<div class="col"><h3>${STAGE_TITLES[dsTranVong[0].stage]}</h3>
        <div class="slots">${dsTranVong.map(match => matchCardHtml(tournament, match)).join('')}</div></div>`).join('')}</div>${podiumHtml(tournament, ev.id)}`;
    }).join('');
  }

  const renderCurrentView = () => ctx.requestRender();

  function handleMatchAction(actionButton, matchId) {
    const tournament = ctx.currentTournament();
    const currentScore = tournament.scores[matchId] ?? { s1: 0, s2: 0, status: 'live' };
    const action = actionButton.dataset.act;
    // +/− không khoá nút: SDK ghi lạc quan vào bộ nhớ, mất mạng vẫn bấm tiếp được như admin giải cũ
    const writeScore = (scoreValue, triggerButton = actionButton, successMessage = '') => ctx.runWrite(triggerButton,
      () => ctx.store.clubSetScore(tournament.id, matchId, scoreValue), successMessage);
    if (action !== 'clear') armedClearMatchId = null;
    if (action !== 'forfeit-open') forfeitOpenMatchId = null;
    if (action === 'inc' || action === 'dec') {
      const scoreKey = `s${actionButton.dataset.side}`;
      const nextScore = { s1: currentScore.s1, s2: currentScore.s2, status: 'live' };
      nextScore[scoreKey] = Math.max(0, Math.min(MAX_POINTS, currentScore[scoreKey] + (action === 'inc' ? 1 : -1)));
      writeScore(nextScore, null);
    } else if (action === 'start') writeScore({ s1: 0, s2: 0, status: 'live' });
    else if (action === 'finish') {
      const match = tournament.view.byId[matchId];
      const { isFinishable, lyDo } = checkFinishScore(currentScore, scoringRuleOf(tournament.t.format, match.stage));
      if (!isFinishable) { ctx.showToast(lyDo); return; }
      writeScore({ s1: currentScore.s1, s2: currentScore.s2, status: 'done' }, actionButton, `Đã kết thúc trận ${currentScore.s1}–${currentScore.s2}`);
    } else if (action === 'reopen') writeScore({ s1: currentScore.s1, s2: currentScore.s2, status: 'live' });
    else if (action === 'forfeit-open') { forfeitOpenMatchId = matchId; renderCurrentView(); }
    else if (action === 'forfeit-cancel') renderCurrentView();
    else if (action === 'forfeit') {
      const forfeitResult = forfeitScore(tournament.view.byId[matchId], tournament.scores[matchId], Number(actionButton.dataset.loser), actionButton.dataset.reason, tournament.t.format);
      writeScore(forfeitResult, actionButton, `Đã xử thua ${forfeitResult.s1}–${forfeitResult.s2}`);
    } else if (action === 'clear') {
      if (armedClearMatchId === matchId) { armedClearMatchId = null; writeScore(null, actionButton, 'Đã xoá tỷ số'); } else { armedClearMatchId = matchId; renderCurrentView(); }
    }
  }

  function handleTieAction(actionButton) {
    const tournament = ctx.currentTournament();
    const tieBox = actionButton.closest('.tie');
    const { eventId, group } = tieBox.dataset;
    const draftKey = `${eventId}/${group}`;
    const dsMaDoi = [...tieBox.querySelectorAll('li')].map(listItem => listItem.dataset.code);
    const action = actionButton.dataset.act;
    if (action === 'up' || action === 'down') {
      const viTri = dsMaDoi.indexOf(actionButton.closest('li').dataset.code);
      const viTriMoi = action === 'up' ? viTri - 1 : viTri + 1;
      if (viTriMoi < 0 || viTriMoi >= dsMaDoi.length) return;
      [dsMaDoi[viTri], dsMaDoi[viTriMoi]] = [dsMaDoi[viTriMoi], dsMaDoi[viTri]];
      tieDraftsByGroup.set(draftKey, dsMaDoi);
      renderTies(tournament);
    } else if (action === 'save-order') {
      ctx.runWrite(actionButton, () => ctx.store.clubSetOverride(tournament.id, eventId, group, dsMaDoi), 'Đã chốt thứ tự')
        .then(isSaved => { if (isSaved) tieDraftsByGroup.delete(draftKey); renderCurrentView(); });
    } else if (action === 'reset-order') {
      tieDraftsByGroup.delete(draftKey);
      ctx.runWrite(actionButton, () => ctx.store.clubSetOverride(tournament.id, eventId, group, null), 'Đã bỏ chốt');
    }
  }

  for (const containerId of ['view-bang-dau', 'view-nhanh-dau']) {
    elementById(containerId).addEventListener('click', clickEvent => {
      const actionButton = clickEvent.target.closest('button[data-act]');
      if (!actionButton) return;
      if (actionButton.closest('.tie')) { handleTieAction(actionButton); return; }
      const matchCard = actionButton.closest('[data-match-id]');
      if (matchCard) handleMatchAction(actionButton, matchCard.dataset.matchId);
    });
  }

  return { renderGroups, renderBracket };
}
