/* 配置操作の確定時にだけ状態を保存し、ドラッグ途中の不正な位置は保存しない。 */
'use strict';
const $ = id => document.getElementById(id);
const KEY = 'fes-classroom-layout-v1';
const CELL = 36;
let cellSize = CELL;
// 初回は画像の配置を2行下げたデフォルトから始める。
let state = Layout.createInitialState();
let selected = null;
const selectedIds = new Set();
let drag = null;
let editingMonitorId = null;
let loadIssue = '';
let initialUpdated = false;
try {
  const raw = localStorage.getItem(KEY);
  if (raw !== null) {
    const saved = JSON.parse(raw);
    if (Layout.valid(saved)) {
      state = Layout.migrateInitialState(saved);
      initialUpdated = state !== saved;
    }
    else loadIssue = '保存データを読み込めませんでした。新しい配置として開始しています。';
  }
  $('save-status').textContent = raw && !loadIssue ? '保存済みの配置を復元' : '操作後に自動保存';
} catch {
  loadIssue = '保存データを読み込めませんでした。ブラウザの保存設定をご確認ください。';
  $('save-status').textContent = '保存領域を確認してください';
}
// 既存の保存配置に自由ブロックの空配列だけを補い、机の位置は維持する。
state.blocks ||= [];
function message(text, error = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', error);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); $('save-status').textContent = '✓ このブラウザに保存済み'; }
  catch { $('save-status').textContent = '保存できませんでした'; message('配置は変更しましたが、保存に失敗しました。ブラウザの保存設定をご確認ください。', true); }
}
const itemById = id => Layout.floorItems(state).find(item => item.id === id) || state.monitors.find(item => item.id === id);
const deskFor = item => item && (item.deskId ? state.desks.find(desk => desk.id === item.deskId) : item);
const uid = () => globalThis.crypto?.randomUUID?.() || `item-${Date.now()}-${Math.random().toString(36).slice(2)}`;
// 単体操作用の主選択と、まとめて移動する選択集合を同期する。
function selectOnly(id) {
  selectedIds.clear();
  if (id) selectedIds.add(id);
  selected = id;
}
function toggleSelection(id) {
  if (selectedIds.has(id)) selectedIds.delete(id);
  else selectedIds.add(id);
  selected = selectedIds.has(id) ? id : [...selectedIds].at(-1) || null;
}
function selectedDeskIds() {
  // 机とそのモニターを両方選んでも、その机は一度だけ動かす。
  return [...new Set([...selectedIds].map(id => deskFor(itemById(id))?.id).filter(Boolean))];
}
// 表示幅から1マスの大きさを求める。論理座標は変えず、表示と入力だけを換算する。
function updateCellSize() {
  const width = $('board-container').clientWidth;
  cellSize = width > 4 ? (width - 4) / state.width : CELL;
  $('board').style.setProperty('--cell', `${cellSize}px`);
  $('board').style.setProperty('--item-font', `${Math.min(13, cellSize * 0.3)}px`);
}
const insetFor = monitor => (monitor ? 8 : 2) * cellSize / CELL;
function render() {
  const board = $('board');
  board.style.setProperty('--cols', state.width);
  board.style.setProperty('--rows', state.height);
  updateCellSize();
  board.replaceChildren();
  state.desks.forEach((desk, index) => makeItem(desk, desk, `机 ${index + 1}`, false));
  state.blocks.forEach(block => makeItem(block, block, block.name, false));
  state.monitors.forEach(monitor => makeItem(monitor, deskFor(monitor), monitor.text || 'モニター', true));
  const item = itemById(selected);
  const desk = deskFor(item);
  $('selection').textContent = selectedIds.size > 1 ? `${selectedIds.size}個を選択中 ／ ${selectedDeskIds().length}個をまとめて移動` : item ? `${item.deskId ? 'モニター' : item.name || '机'} ／ 横${desk.x + 1}・縦${desk.y + 1}` : '未選択';
  // 複数選択中は移動に限定し、意図しない一括削除・回転を防ぐ。
  $('rotate').disabled = $('delete').disabled = !item || selectedIds.size > 1;
  $('rotate').disabled ||= Boolean(item?.deskId);
  $('room-width').value = state.width;
  $('room-height').value = state.height;
  $('count').textContent = `机 ${state.desks.length} ／ モニター ${state.monitors.length} ／ ブロック ${state.blocks.length}`;
}
function makeItem(item, desk, label, monitor) {
  const button = document.createElement('button');
  const { w, h } = Layout.size(desk);
  const inset = insetFor(monitor);
  button.className = `item ${monitor ? 'monitor' : item.color ? 'block' : 'desk'}${selectedIds.has(item.id) ? ' selected' : ''}`;
  if (item.color) Object.assign(button.style, { backgroundColor: item.color, borderColor: '#65756b', color: Layout.textColor(item.color) });
  button.dataset.id = item.id;
  button.textContent = label;
  button.title = label;
  button.setAttribute('aria-label', `${label}、横${desk.x + 1}、縦${desk.y + 1}`);
  button.setAttribute('aria-pressed', String(selectedIds.has(item.id)));
  Object.assign(button.style, { left: `${desk.x * cellSize + inset}px`, top: `${desk.y * cellSize + inset}px`, width: `${w * cellSize - inset * 2}px`, height: `${h * cellSize - inset * 2}px` });
  button.addEventListener('pointerdown', event => startDrag(event, item));
  button.addEventListener('click', event => {
    // マウス操作はpointerdown/upで処理済み。キーボードのクリックだけをここで扱う。
    if (event.detail !== 0 || drag) return;
    if (event.shiftKey) toggleSelection(item.id);
    else selectOnly(item.id);
    render(); focusSelected();
    if (!event.shiftKey && item.deskId) editMonitor(item);
  });
  $('board').append(button);
}
function focusSelected() { $('board').querySelector(`[data-id="${selected}"]`)?.focus({ preventScroll: true }); }
function commit(text) { render(); message(text); save(); }
// テキストはHTMLとして扱わず、textContentとCanvasの文字描画にだけ渡す。
function editMonitor(monitor) {
  editingMonitorId = monitor.id;
  $('monitor-text').value = monitor.text || '';
  $('monitor-dialog').showModal();
  $('monitor-text').focus();
}
$('cancel-monitor').addEventListener('click', () => $('monitor-dialog').close());
$('monitor-dialog').addEventListener('close', () => { editingMonitorId = null; focusSelected(); });
$('monitor-form').addEventListener('submit', event => {
  event.preventDefault();
  const monitor = state.monitors.find(item => item.id === editingMonitorId);
  if (!monitor) return $('monitor-dialog').close();
  monitor.text = $('monitor-text').value.trim().slice(0, 80);
  $('monitor-dialog').close();
  commit('モニターのテキストを保存しました。');
  focusSelected();
});
// DOM全体のスクリーンショットではなく、教室データだけをPNGへ描画する。
$('export-image').addEventListener('click', () => {
  if (drag) return;
  const button = $('export-image');
  button.disabled = true;
  const fail = () => { button.disabled = false; message('画像を保存できませんでした。もう一度お試しください。', true); };
  try {
    const canvas = document.createElement('canvas');
    ClassroomExport.draw(canvas, state);
    canvas.toBlob(blob => {
      if (!blob) return fail();
      try {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'classroom-layout.png';
        document.body.append(link);
        link.click(); link.remove();
        // ダウンロード開始前に解放しないよう、少し遅らせてURLを破棄する。
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        button.disabled = false;
        message('教室のPNG画像を出力しました。');
      } catch { fail(); }
    }, 'image/png');
  } catch { fail(); }
});
$('add').addEventListener('click', () => {
  if ($('item-type').value === 'monitor') {
    const chosen = deskFor(itemById(selected));
    const free = desk => !state.monitors.some(monitor => monitor.deskId === desk.id);
    const desk = chosen && state.desks.includes(chosen) && free(chosen) ? chosen : state.desks.find(free);
    if (!desk) return message('先に空いている机を追加してください。机1台につきモニターは1台まで載せられます。', true);
    const monitor = { id: uid(), deskId: desk.id, direction: desk.rotation };
    state.monitors.push(monitor); selectOnly(monitor.id);
  } else {
    const desk = { id: uid(), x: 0, y: 0, rotation: 0 };
    let found = false;
    for (let y = 0; y < state.height && !found; y++) for (let x = 0; x < state.width && !found; x++) {
      Object.assign(desk, { x, y }); found = Layout.canPlace(state, desk);
    }
    if (!found) return message('机を追加できる空きスペースがありません。', true);
    state.desks.push(desk); selectOnly(desk.id);
  }
  commit('配置物を追加しました。');
});
// 一つでも条件が不正なら追加せず、空き場所がある場合にだけ保存する。
$('block-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('block-name').value.trim();
  const width = Number($('block-width').value), height = Number($('block-height').value);
  const color = $('block-color').value;
  if (!name || name.length > 80) return message('ブロックの名前を1〜80文字で入力してください。', true);
  if (![width, height].every(value => Number.isInteger(value) && value >= 1 && value <= 50)) return message('ブロックの縦横は1〜50の整数を入力してください。', true);
  if (!/^#[0-9a-f]{6}$/i.test(color)) return message('ブロックの色を選んでください。', true);
  const block = { id: uid(), name, color, width, height, rotation: 0, x: 0, y: 0 };
  let found = false;
  for (let y = 0; y < state.height && !found; y++) for (let x = 0; x < state.width && !found; x++) {
    Object.assign(block, { x, y }); found = Layout.canPlace(state, block);
  }
  if (!found) return message('指定サイズのブロックを置ける空きスペースがありません。', true);
  state.blocks.push(block); selectOnly(block.id);
  commit(`「${name}」を追加しました。`);
});
function rotate() {
  if (selectedIds.size > 1) return;
  const item = itemById(selected);
  // モニター単独の向き変更は使わず、机の回転だけを受け付ける。
  if (!item || item.deskId) return;
  {
    const next = { ...item, rotation: (item.rotation + 1) % 4 };
    if (!Layout.canPlace(state, next)) return message('回転できません。ほかの配置物か教室の外に重なります。', true);
    Object.assign(item, next);
    state.monitors.filter(monitor => monitor.deskId === item.id).forEach(monitor => { monitor.direction = (monitor.direction + 1) % 4; });
  }
  commit('90度回転しました。'); focusSelected();
}
function remove() {
  if (selectedIds.size > 1) return;
  const item = itemById(selected);
  if (!item) return;
  state.desks = state.desks.filter(desk => desk.id !== item.id);
  state.blocks = state.blocks.filter(block => block.id !== item.id);
  state.monitors = state.monitors.filter(monitor => monitor.id !== item.id && monitor.deskId !== item.id);
  selectOnly(null); commit('選択した配置物を削除しました。');
}
$('rotate').addEventListener('click', rotate);
$('delete').addEventListener('click', remove);
// リセット時は、画像を基にした既定の机配置へ戻す。
$('reset-layout').addEventListener('click', () => {
  if (!window.confirm('現在の配置を26×16マス・机51台のデフォルト配置に戻します。追加したモニターと自由ブロックは削除されます。よろしいですか？')) return;
  state = Layout.createInitialState();
  selectOnly(null);
  commit('黒板側に2行追加したデフォルト配置に戻しました。');
});
$('resize').addEventListener('click', () => {
  const width = Number($('room-width').value), height = Number($('room-height').value);
  if (![width, height].every(value => Number.isInteger(value) && value >= 4 && value <= 50)) return message('教室の縦横は4〜50の整数を入力してください。', true);
  const next = { ...state, width, height };
  if (!Layout.valid(next)) return message('配置物が教室からはみ出します。先に配置物を移動してください。', true);
  state = next; commit('教室のサイズを変更しました。');
});
// ポインターを捕捉し、教室の外で離した場合も必ずドラッグを終了する。
function startDrag(event, item) {
  if (event.button !== 0 || drag) return;
  event.preventDefault();
  if (event.shiftKey) {
    toggleSelection(item.id); render(); focusSelected();
    return;
  }
  // 選択済みの机からドラッグしたときは集合を保ち、クリックだけなら終了時に単体に戻す。
  if (!selectedIds.has(item.id)) selectOnly(item.id);
  selected = item.id;
  render();
  const element = $('board').querySelector(`[data-id="${item.id}"]`);
  const desk = deskFor(item);
  drag = { id: item.id, deskIds: selectedDeskIds(), group: selectedIds.size > 1, originX: desk.x, originY: desk.y, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, cellSize, x: desk.x, y: desk.y, moved: false };
  element.classList.add('dragging');
  $('board').setPointerCapture(event.pointerId);
}
function targetDesk(x, y, monitor) {
  return state.desks.find(desk => { const { w, h } = Layout.size(desk); return x >= desk.x && y >= desk.y && x < desk.x + w && y < desk.y + h && !state.monitors.some(other => other.id !== monitor.id && other.deskId === desk.id); });
}
$('board').addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const rect = $('board').getBoundingClientRect();
  const item = itemById(drag.id);
  drag.moved ||= Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4;
  if (!drag.moved) return;
  const monitor = Boolean(item.deskId) && !drag.group;
  drag.x = drag.originX + Math.round((event.clientX - drag.startX) / drag.cellSize);
  drag.y = drag.originY + Math.round((event.clientY - drag.startY) / drag.cellSize);
  // 載せ替え先は、モニターの左上ではなくポインターのある机で判定する。
  drag.target = monitor ? targetDesk(Math.floor((event.clientX - rect.left - 2) / cellSize), Math.floor((event.clientY - rect.top - 2) / cellSize), item) : null;
  const dx = drag.x - drag.originX, dy = drag.y - drag.originY;
  const allowed = monitor ? Boolean(drag.target) : Boolean(Layout.moveDesks(state, drag.deskIds, dx, dy));
  // プレビュー中は保存状態を触らず、選択した机と机上のモニターを同じ量だけ動かす。
  const previewItems = monitor ? [item] : [...Layout.floorItems(state), ...state.monitors].filter(other => drag.deskIds.includes(deskFor(other).id));
  previewItems.forEach(other => {
    const desk = deskFor(other), inset = insetFor(Boolean(other.deskId));
    const element = $('board').querySelector(`[data-id="${other.id}"]`);
    element.style.left = `${(desk.x + dx) * cellSize + inset}px`;
    element.style.top = `${(desk.y + dy) * cellSize + inset}px`;
    element.classList.add('dragging');
    element.classList.toggle('invalid', !allowed);
  });
});
function finishDrag(event, cancel = false) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const current = drag; drag = null;
  if ($('board').hasPointerCapture(event.pointerId)) $('board').releasePointerCapture(event.pointerId);
  const item = itemById(current.id);
  if (cancel || !current.moved) {
    if (!cancel) selectOnly(item.id);
    render(); focusSelected();
    if (!cancel && item.deskId) editMonitor(item);
    return;
  }
  const monitorOnly = item.deskId && !current.group;
  const next = monitorOnly ? null : Layout.moveDesks(state, current.deskIds, current.x - current.originX, current.y - current.originY);
  if (monitorOnly && current.target) item.deskId = current.target.id;
  else if (next) state = next;
  else { render(); message('そこには置けません。選択した配置物をすべて元の位置に戻しました。', true); focusSelected(); return; }
  commit(current.group ? '選択した配置物をまとめて移動しました。' : '配置を移動しました。'); focusSelected();
}
$('board').addEventListener('pointerup', event => finishDrag(event));
$('board').addEventListener('pointercancel', event => finishDrag(event, true));
$('board').addEventListener('lostpointercapture', event => finishDrag(event, true));
document.addEventListener('keydown', event => {
  // フォーム操作中やドラッグ中にはショートカットを発火させない。
  if (drag || $('monitor-dialog').open || event.ctrlKey || event.metaKey || event.altKey || ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
  const item = itemById(selected);
  if (!item) return;
  if (event.key.toLowerCase() === 'r') { event.preventDefault(); rotate(); }
  if (event.key === 'Delete') { event.preventDefault(); remove(); }
  const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (delta && (!item.deskId || selectedIds.size > 1)) {
    event.preventDefault();
    const next = Layout.moveDesks(state, selectedDeskIds(), delta[0], delta[1]);
    if (!next) return message('その方向には移動できません。', true);
    state = next; commit('選択した配置物を1マス移動しました。'); focusSelected();
  }
});
// 表示領域が変わったときも教室全体を収める。途中のドラッグは確定せず終了する。
if (typeof ResizeObserver !== 'undefined') {
  let previousWidth = -1;
  new ResizeObserver(() => {
    const width = $('board-container').clientWidth;
    if (width === previousWidth) return;
    previousWidth = width;
    if (drag) finishDrag({ pointerId: drag.pointerId }, true);
    render();
  }).observe($('board-container'));
}
render();
if (initialUpdated) {
  message('画像の机配置を2マス下へ移動し、26×16マスのデフォルト配置に更新しました。');
  save();
}
if (loadIssue) message(loadIssue, true);

