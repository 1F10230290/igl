/* 外部画像・ライブラリを使わず、教室の全マスを固定解像度でPNGへ描画する。 */
(function (root) {
  'use strict';
  function draw(canvas, state) {
    // 教室の枠の上に、画面と同じ案内を設ける。
    const cell = 64, border = 2, header = 36;
    canvas.width = state.width * cell + border * 2;
    canvas.height = state.height * cell + border * 2 + header;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvasを利用できません。');
    ctx.fillStyle = '#fcfcf8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '16px "Yu Gothic UI", "Meiryo", sans-serif';
    ctx.fillStyle = '#426352'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('プロジェクター', canvas.width / 2, header / 2);
    ctx.strokeStyle = '#e0e5da'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= state.width; x++) { ctx.moveTo(border + x * cell, header + border); ctx.lineTo(border + x * cell, canvas.height - border); }
    for (let y = 0; y <= state.height; y++) { ctx.moveTo(border, header + border + y * cell); ctx.lineTo(canvas.width - border, header + border + y * cell); }
    ctx.stroke();
    state.desks.forEach((desk, index) => rectangle(desk, false, `机 ${index + 1}`));
    (state.blocks || []).forEach(block => rectangle(block, false, block.name));
    state.monitors.forEach(monitor => {
      const desk = state.desks.find(item => item.id === monitor.deskId);
      rectangle(desk, true, monitor.text || 'モニター');
    });
    ctx.strokeStyle = '#829386'; ctx.lineWidth = border;
    ctx.strokeRect(border / 2, header + border / 2, canvas.width - border, canvas.height - header - border);
    return canvas;

    function rectangle(desk, monitor, text) {
      const { w, h } = root.Layout.size(desk);
      const inset = (monitor ? 8 : 2) * cell / 36;
      const x = border + desk.x * cell + inset, y = header + border + desk.y * cell + inset;
      const width = w * cell - inset * 2, height = h * cell - inset * 2;
      ctx.fillStyle = desk.color && !monitor ? desk.color : monitor ? '#628eaa' : '#d3ad78';
      ctx.fillRect(x, y, width, height);
      ctx.strokeStyle = desk.color && !monitor ? '#65756b' : monitor ? '#426e8a' : '#b18c58'; ctx.lineWidth = 2;
      ctx.strokeRect(x, y, width, height);
      ctx.save();
      ctx.beginPath(); ctx.rect(x + 2, y + 2, width - 4, height - 4); ctx.clip();
      ctx.fillStyle = desk.color && !monitor ? root.Layout.textColor(desk.color) : monitor ? '#ffffff' : '#4e3e28';
      // 長いテキストは改行し、枠内に収まる文字サイズへ縮小する。
      let lines = [], fontSize = 16;
      for (; fontSize >= 6; fontSize--) {
        ctx.font = `${fontSize}px "Yu Gothic UI", "Meiryo", sans-serif`;
        lines = wrap(ctx, text, width - 8);
        if (lines.length * fontSize * 1.3 <= height - 8) break;
      }
      const lineHeight = Math.max(fontSize, 6) * 1.3;
      const maxLines = Math.max(1, Math.floor((height - 6) / lineHeight));
      if (lines.length > maxLines) {
        lines = lines.slice(0, maxLines);
        let tail = lines.at(-1);
        while (tail && ctx.measureText(`${tail}…`).width > width - 8) tail = tail.slice(0, -1);
        lines[lines.length - 1] = `${tail}…`;
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      lines.forEach((line, index) => ctx.fillText(line, x + width / 2, y + height / 2 + (index - (lines.length - 1) / 2) * lineHeight));
      ctx.restore();
    }
  }
  // 日本語は空白で区切られないため、文字ごとに幅を測って折り返す。
  function wrap(ctx, text, width) {
    const lines = [];
    for (const paragraph of text.split('\n')) {
      let line = '';
      for (const character of paragraph) {
        if (line && ctx.measureText(line + character).width > width) { lines.push(line); line = ''; }
        line += character;
      }
      lines.push(line);
    }
    return lines;
  }
  root.ClassroomExport = { draw };
  if (typeof module !== 'undefined') module.exports = { draw };
})(globalThis);
