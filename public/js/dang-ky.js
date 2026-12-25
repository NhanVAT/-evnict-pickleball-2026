// Form đăng ký giải: /dang-ky?id=<id>. Ghi vào /clb/tournaments/<id>/registrations (luật DB chỉ cho tạo mới
// khi giải đang mở đăng ký). Kiểm tra phía trình duyệt bám đúng luật DB để người dùng thấy lỗi trước khi gửi.
import { esc } from './util.js';
import {
  GENDER_OPTIONS, SELF_LEVEL_OPTIONS, REGISTRATION_LIMITS, STATUS_LABELS,
  buildNameSuggestions, countActiveRegistrations, describeWriteError, findClubPlayerIdByName,
  isNameAlreadyRegistered, prepareRegistration, registrationClosedReason,
} from './club-data.js';
import { setupSiteNav, watchClubData, getPageParam, pageHref, stateBoxHtml, homeLinkHtml, setHtmlIfChanged } from './page-shell.js';
import { iconHtml, registrationProgressHtml, tournamentMetaListHtml } from './club-render.js';

const $ = selector => document.querySelector(selector);
const tournamentId = getPageParam('id');
// Firebase không báo lỗi khi mất mạng mà xếp hàng chờ gửi: quá ngần này thì nói rõ cho người dùng
const SUBMIT_SLOW_MS = 8000;
const FIELD_NAMES = ['name', 'unit', 'gender', 'selfLevel', 'note'];

const form = $('#reg-form');
let latestSnapshot = null;
let currentMeta = null;
let currentTournamentNode = null;
let clubPlayers = {};
let isSubmitting = false;
let storePromise = null;

// ---------- Dựng form một lần (không vẽ lại theo dữ liệu để khỏi mất chữ đang gõ)
const choiceCheckHtml = () => `<span class="choice-check" aria-hidden="true">${iconHtml('check')}</span>`;

// Trình "Chưa rõ" (giá trị rỗng) có ô riêng rộng hết hàng, ký hiệu dấu hỏi
function levelChoiceHtml(option) {
  const isUnknown = option.value === '';
  const levelClass = isUnknown ? 'lv-unknown' : `lv-${esc(option.value)}`;
  return `<label class="choice choice-level ${levelClass}">
      <input type="radio" name="selfLevel" value="${esc(option.value)}">
      <span class="level-key" aria-hidden="true">${isUnknown ? '?' : esc(option.label)}</span>
      <span class="level-text"><b>${isUnknown ? esc(option.label) : `Trình ${esc(option.label)}`}</b><span class="level-desc">${esc(option.moTa)}</span></span>
      ${choiceCheckHtml()}</label>`;
}

function buildChoiceControls() {
  $('#gender-choices').innerHTML = GENDER_OPTIONS.map(option => `<label class="choice">
      <input type="radio" name="gender" value="${esc(option.value)}"><span>${esc(option.label)}</span>${choiceCheckHtml()}</label>`).join('');
  $('#level-choices').innerHTML = SELF_LEVEL_OPTIONS.map(levelChoiceHtml).join('');
}

const checkedValueOf = name => form.querySelector(`input[name="${name}"]:checked`)?.value ?? null;

function readFormInput() {
  return {
    name: form.elements.name.value, unit: form.elements.unit.value, note: form.elements.note.value,
    gender: checkedValueOf('gender') ?? '', selfLevel: checkedValueOf('selfLevel'),
  };
}

function showFieldErrors(errors) {
  for (const fieldName of FIELD_NAMES) {
    const errorElement = $(`#err-${fieldName}`);
    errorElement.textContent = errors[fieldName] ?? '';
    errorElement.closest('.field').classList.toggle('has-error', Boolean(errors[fieldName]));
  }
}

function showSubmitError(message) {
  const errorElement = $('#submit-error');
  errorElement.textContent = message;
  errorElement.hidden = !message;
}

// ---------- Theo dõi dữ liệu
function updateNameHints() {
  const name = form.elements.name.value;
  const playerId = findClubPlayerIdByName(name, clubPlayers);
  $('#reg-name-hint').textContent = playerId
    ? 'Tên có trong danh sách VĐV của CLB: đăng ký sẽ gắn với hồ sơ này.'
    : 'Gõ vài chữ để chọn tên có sẵn (VĐV đã từng thi đấu), hoặc nhập tên mới.';
  // Chọn đúng VĐV có sẵn thì điền giúp phòng nếu còn trống
  if (playerId && !form.elements.unit.value.trim() && clubPlayers[playerId]?.unit) form.elements.unit.value = clubPlayers[playerId].unit;
  const isDuplicate = isNameAlreadyRegistered(currentTournamentNode, name);
  $('#dup-warning').hidden = !isDuplicate;
  $('#dup-warning').textContent = isDuplicate ? 'Tên này đã có trong danh sách đăng ký giải. Nếu đó là bạn thì không cần đăng ký lại; nếu là người trùng tên thì cứ gửi.' : '';
}

function renderSummary(giai) {
  const soDangKy = countActiveRegistrations(currentTournamentNode);
  const capacity = currentMeta.capacity;
  $('#hero-title').textContent = currentMeta.name;
  $('#hero-meta').innerHTML = [currentMeta.dateText, currentMeta.hours, currentMeta.venue].filter(Boolean).map(text => `<span>${esc(text)}</span>`).join('');
  document.title = `Đăng ký: ${currentMeta.name} · CLB Pickleball EVNICT`;
  // Giải cũ không đăng ký online nên không có số người đăng ký
  const countHtml = giai.isLegacy ? '' : registrationProgressHtml(soDangKy, capacity);
  setHtmlIfChanged($('#reg-summary'), `<div class="reg-aside-top"><span class="t-badge st-${esc(currentMeta.status)}">${esc(STATUS_LABELS[currentMeta.status] ?? '')}</span>
      <a href="${esc(pageHref('giai', { id: giai.id }, giai.isLegacy ? '' : 'list'))}">${giai.isLegacy ? 'Xem giải' : 'Xem danh sách'} ${iconHtml('arrow')}</a></div>
    <h2>${esc(currentMeta.name)}</h2>
    ${tournamentMetaListHtml(currentMeta, 'feature-meta')}
    ${countHtml}`);
  const isFull = Boolean(capacity) && soDangKy >= capacity;
  $('#capacity-warning').hidden = !isFull;
  $('#capacity-warning').textContent = isFull ? `Đã đủ ${capacity} chỗ. Bạn vẫn gửi được để vào danh sách chờ; Ban tổ chức sẽ báo lại.` : '';
}

function renderClosedState() {
  const closedReason = registrationClosedReason(currentMeta);
  $('#reg-closed').hidden = !closedReason;
  $('#reg-closed').innerHTML = closedReason ? stateBoxHtml('empty', closedReason) : '';
  // Đang gửi dở thì không khoá form giữa chừng, kết quả ghi sẽ tự báo
  if (!isSubmitting) $('#reg-fields').disabled = Boolean(closedReason);
  form.classList.toggle('is-closed', Boolean(closedReason));
}

function showRegState(html) {
  $('#reg-state').innerHTML = html;
  $('#reg-state').hidden = !html;
  $('#reg-panel').hidden = Boolean(html);
}

function applySnapshot(snapshot) {
  latestSnapshot = snapshot;
  if (!tournamentId) {
    showRegState(stateBoxHtml('empty', 'Thiếu mã giải trong đường link.', homeLinkHtml('Xem các giải của CLB')));
    return;
  }
  const giai = snapshot.model.tournaments.find(tournament => tournament.id === tournamentId);
  if (!snapshot.isClubLoaded && !giai) {
    showRegState(snapshot.isUnavailable
      ? stateBoxHtml('error', 'Chưa tải được thông tin giải (mạng chậm hoặc bị chặn). Trang sẽ tự hiện khi kết nối được.', homeLinkHtml())
      : stateBoxHtml('loading', 'Đang tải thông tin giải…'));
    return;
  }
  if (!giai) {
    // Giải cũ (file tĩnh) có thể đến trước /clb; chỉ kết luận "không có" khi /clb đã tải
    if (!snapshot.isClubLoaded) return;
    showRegState(stateBoxHtml('empty', 'Không tìm thấy giải này. Có thể đường link bị sai hoặc giải chưa được công bố.', homeLinkHtml('Xem các giải của CLB')));
    return;
  }
  currentMeta = giai.meta;
  currentTournamentNode = giai.node;
  clubPlayers = snapshot.club?.players ?? {};
  $('#name-suggestions').innerHTML = buildNameSuggestions(clubPlayers, snapshot.legacy?.players)
    .map(name => `<option value="${esc(name)}"></option>`).join('');
  showRegState('');
  renderSummary(giai);
  renderClosedState();
  updateNameHints();
}

// ---------- Gửi
function setSubmitting(isBusy) {
  isSubmitting = isBusy;
  $('#submit-button').disabled = isBusy;
  $('#submit-button').textContent = isBusy ? 'Đang gửi…' : 'Gửi đăng ký';
}

function showDone(payload) {
  const levelOption = SELF_LEVEL_OPTIONS.find(option => option.value === payload.selfLevel);
  form.hidden = true;
  $('#reg-done').hidden = false;
  $('#reg-done').innerHTML = `<div class="ok-box" role="status">
      <span class="ok-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
      <h2>Đã ghi nhận đăng ký</h2>
      <div class="ok-chips"><span>${esc(payload.name)}</span><span>${esc(payload.unit)}</span><span>Tự đánh giá: ${esc(levelOption?.label ?? 'Chưa rõ')}</span></div>
      <p>Ban tổ chức sẽ duyệt và xếp trình. Theo dõi tên bạn trong danh sách đăng ký của giải.</p>
      <div class="t-actions">
        <a class="btn cta" href="${esc(pageHref('giai', { id: tournamentId }, 'list'))}">Xem danh sách đăng ký ${iconHtml('arrow')}</a>
        <button class="btn btn-soft" type="button" id="register-another">Đăng ký thêm người khác</button>
      </div>
    </div>`;
  $('#register-another').addEventListener('click', () => {
    form.reset();
    updateNoteCounter();
    showFieldErrors({});
    $('#reg-done').hidden = true;
    form.hidden = false;
    if (latestSnapshot) applySnapshot(latestSnapshot);
    form.elements.name.focus();
  });
  $('#reg-done').scrollIntoView({ block: 'start', behavior: 'smooth' });
}

async function submitRegistration(event) {
  event.preventDefault();
  if (isSubmitting) return;
  showSubmitError('');
  const { errors, payload } = prepareRegistration(readFormInput(), clubPlayers);
  showFieldErrors(errors);
  if (!payload) {
    form.querySelector('.field.has-error input, .field.has-error textarea')?.focus();
    return;
  }
  const closedReason = registrationClosedReason(currentMeta);
  if (closedReason || !currentTournamentNode) { showSubmitError(closedReason ?? 'Giải này không nhận đăng ký.'); return; }
  const store = await storePromise;
  if (!store) { showSubmitError('Chưa kết nối được máy chủ. Kiểm tra mạng rồi tải lại trang.'); return; }

  setSubmitting(true);
  const slowTimer = setTimeout(() => {
    showSubmitError('Mạng đang chậm: đăng ký đang chờ gửi. Đừng đóng hay tải lại trang; khi có mạng hệ thống sẽ gửi tiếp và báo tại đây.');
  }, SUBMIT_SLOW_MS);
  try {
    await store.clubPush(`tournaments/${tournamentId}/registrations`, payload);
    showSubmitError('');
    showDone(payload);
  } catch (error) {
    console.error(error);
    showSubmitError(describeWriteError(error));
  } finally {
    clearTimeout(slowTimer);
    setSubmitting(false);
    if (currentMeta) renderClosedState();
  }
}

function updateNoteCounter() {
  $('#note-counter').textContent = `${form.elements.note.value.length}/${REGISTRATION_LIMITS.noteMax}`;
}

// ---------- Khởi động
setupSiteNav('dangKy');
buildChoiceControls();
form.addEventListener('submit', submitRegistration);
form.elements.name.addEventListener('input', updateNameHints);
form.elements.note.addEventListener('input', updateNoteCounter);
storePromise = watchClubData(applySnapshot, { isLegacyScoresNeeded: false });
