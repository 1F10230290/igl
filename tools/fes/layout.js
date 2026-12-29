/* UIから独立した配置ルール。ブラウザとNode.jsのテストで共用する。 */
(function (root) {
  'use strict';
  // 自由ブロックは指定寸法、机は従来の2×1マスを使う。
  const size = item => {
    const w = item.width ?? 2, h = item.height ?? 1;
    return item.rotation % 2 ? { w: h, h: w } : { w, h };
  };
  const floorItems = state => [...state.desks, ...(state.blocks || [])];
  // 選んだ背景色に対して、文字が読みやすい白黒を選ぶ。
  function textColor(color) {
    const channels = [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 > 0.179 ? '#000000' : '#ffffff';
  }
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const DEFAULT_PRESET = 'classroom-photo-front-two-v1';
  // 提供画像の机51台を再現し、黒板側へ空白2行を追加した配置を既定にする。
  function createInitialState() {
    const desks = [];
    // 画像の上3段は9台、下3段は右端の1台がなく8台。座標は0始まり。
    const columns = [2, 5, 7, 10, 12, 15, 17, 20, 22];
    for (let row = 0; row < 6; row++) {
      const count = row < 3 ? 9 : 8;
      for (let column = 0; column < count; column++) {
        desks.push({ id: `desk-${desks.length + 1}`, x: columns[column], y: 1 + row * 2 + 2, rotation: 0 });
      }
    }
    return { version: 1, manualPlacement: true, defaultPreset: DEFAULT_PRESET, width: 26, height: 16, desks, monitors: [], blocks: [] };
  }
  // 今回の既定配置を一度だけ適用する。以後の移動・追加は上書きしない。
  function migrateInitialState(saved) {
    return saved.defaultPreset === DEFAULT_PRESET ? saved : createInitialState();
  }
  function canPlace(state, desk) {
    const rect = { ...desk, ...size(desk) };
    return Number.isInteger(desk.x) && Number.isInteger(desk.y) && rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= state.width && rect.y + rect.h <= state.height && !floorItems(state).some(other => other.id !== desk.id && overlaps(rect, { ...other, ...size(other) }));
  }
  // 全台を移動した後の座標で判定する。失敗時は元の状態を一切変更しない。
  function moveDesks(state, ids, dx, dy) {
    const moving = new Set(ids);
    if (!moving.size || !Number.isInteger(dx) || !Number.isInteger(dy) || [...moving].some(id => !floorItems(state).some(item => item.id === id))) return null;
    const translate = item => moving.has(item.id) ? { ...item, x: item.x + dx, y: item.y + dy } : item;
    const next = { ...state, desks: state.desks.map(translate), blocks: (state.blocks || []).map(translate) };
    return floorItems(next).filter(item => moving.has(item.id)).every(item => canPlace(next, item)) ? next : null;
  }
  // 壊れた保存データは画面へ渡さず、配置・ID・親子関係まで確認する。
  function valid(state) {
    if (!state || state.version !== 1 || !Number.isInteger(state.width) || !Number.isInteger(state.height) || state.width < 4 || state.width > 50 || state.height < 4 || state.height > 50 || !Array.isArray(state.desks) || !Array.isArray(state.monitors)) return false;
    // blocksがない旧保存データも読み込めるようにする。
    if (state.blocks !== undefined && !Array.isArray(state.blocks)) return false;
    const items = [...floorItems(state), ...state.monitors];
    if (items.some(item => !item || typeof item.id !== 'string') || new Set(items.map(item => item.id)).size !== items.length) return false;
    if (!(state.blocks || []).every(block => typeof block.name === 'string' && block.name.trim().length > 0 && block.name.length <= 80 && /^#[0-9a-f]{6}$/i.test(block.color) && [block.width, block.height].every(value => Number.isInteger(value) && value >= 1 && value <= 50) && Number.isInteger(block.rotation) && block.rotation >= 0 && block.rotation < 4 && canPlace(state, block))) return false;
    return state.desks.every(desk => Number.isInteger(desk.rotation) && desk.rotation >= 0 && desk.rotation < 4 && canPlace(state, desk)) && state.monitors.every(monitor => state.desks.some(desk => desk.id === monitor.deskId) && Number.isInteger(monitor.direction) && monitor.direction >= 0 && monitor.direction < 4 && (monitor.text === undefined || (typeof monitor.text === 'string' && monitor.text.length <= 80))) && new Set(state.monitors.map(monitor => monitor.deskId)).size === state.monitors.length;
  }
  const api = { size, floorItems, textColor, canPlace, moveDesks, valid, createInitialState, migrateInitialState };
  root.Layout = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);

