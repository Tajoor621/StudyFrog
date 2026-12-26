export function initCanvas($, status) {
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const buffer = document.createElement('canvas');
  buffer.width = canvas.width;
  buffer.height = canvas.height;
  const bufferCtx = buffer.getContext('2d');
  let undoStack = [];
  let photo = null;
  let dirty = false;
  let tool = 'pointer';
  let stroke = null;
  let lastPoint = null;
  function blank() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  blank();

  function snapshot() {
    undoStack.push(canvas.toDataURL('image/png'));
    if (undoStack.length > 20) undoStack.shift();
  }

  function drawPhoto(img) {
    snapshot();
    blank();
    const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    dirty = true;
  }

  $('photo').addEventListener('change', event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 12e6) {
      status('Use a PNG, JPEG or WebP under 12 MB.');
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      photo = img;
      drawPhoto(img);
      URL.revokeObjectURL(url);
      status('Photo imported.');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      status('Unable to decode photo.');
    };
    img.src = url;
  });

  $('addText').onclick = () => {
    const text = $('caption').value.trim();
    if (!text) return status('Enter label text first.');
    let x = 480;
    let y = 270;
    if ($('labelAtPoint').checked) {
      if (!lastPoint) return status('Click the canvas first, or turn off placement at the last click.');
      [x, y] = lastPoint;
    }
    snapshot();
    ctx.font = 'bold 40px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#fff';
    ctx.strokeText(text, x, y, 900);
    ctx.fillStyle = '#123c72';
    ctx.fillText(text, x, y, 900);
    dirty = true;
    status('Label added.');
  };

  function undo() {
    const prev = undoStack.pop();
    if (!prev) return status('Nothing to undo.');
    const img = new Image();
    img.onload = () => {
      blank();
      ctx.drawImage(img, 0, 0);
      status('Undone.');
    };
    img.src = prev;
  }
  $('undo').onclick = () => {
    if (stroke) return;
    undo();
  };

  $('clear').onclick = () => {
    snapshot();
    blank();
    dirty = false;
    status('Canvas cleared.');
  };

  $('export').onclick = () => {
    const anchor = document.createElement('a');
    anchor.href = canvas.toDataURL('image/png');
    anchor.download = 'study-frog-graphic.png';
    anchor.click();
    status('PNG exported.');
  };
  function pointerPos(event) {
    const rect = canvas.getBoundingClientRect();
    return [
      Math.min(canvas.width, Math.max(0, (event.clientX - rect.left) * (canvas.width / rect.width))),
      Math.min(canvas.height, Math.max(0, (event.clientY - rect.top) * (canvas.height / rect.height)))
    ];
  }

  function inkStyle() {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Number($('inkSize').value) || 6;
    ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : $('inkColor').value;
  }

  function drawMark(points) {
    inkStyle();
    const [x0, y0] = points[0];
    const [x1, y1] = points[points.length - 1];
    ctx.beginPath();
    if (tool === 'pen' || tool === 'eraser') {
      ctx.moveTo(x0, y0);
      if (points.length === 1) ctx.lineTo(x0 + 0.01, y0 + 0.01);
      else for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
      ctx.stroke();
      return;
    }
    if (tool === 'line') {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      return;
    }
    const left = Math.min(x0, x1);
    const top = Math.min(y0, y1);
    const width = Math.max(Math.abs(x1 - x0), 0.5);
    const height = Math.max(Math.abs(y1 - y0), 0.5);
    if (tool === 'ellipse') {
      ctx.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    ctx.strokeRect(left, top, width, height);
  }

  document.querySelectorAll('input[name="tool"]').forEach(input => {
    input.addEventListener('change', () => {
      if (!input.checked) return;
      tool = input.value;
      canvas.style.touchAction = tool === 'pointer' ? 'manipulation' : 'none';
    });
  });
  $('inkSize').addEventListener('input', () => { $('inkSizeValue').textContent = $('inkSize').value; });
  $('guideGrid').addEventListener('change', () => { $('guide').hidden = !$('guideGrid').checked; });

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const point = pointerPos(event);
    if (tool === 'pointer') {
      lastPoint = point;
      return;
    }
    snapshot();
    bufferCtx.clearRect(0, 0, buffer.width, buffer.height);
    bufferCtx.drawImage(canvas, 0, 0);
    stroke = {points: [point]};
    dirty = true;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  canvas.addEventListener('pointermove', event => {
    if (!stroke) return;
    stroke.points.push(pointerPos(event));
    ctx.drawImage(buffer, 0, 0);
    drawMark(stroke.points);
  });
  function finishStroke(commit) {
    if (!stroke) return;
    ctx.drawImage(buffer, 0, 0);
    if (commit) {
      drawMark(stroke.points);
      status(tool === 'eraser' ? 'Eraser mark added. Undo can restore covered pixels.' : 'Mark added.');
    } else {
      undoStack.pop();
      status('Mark cancelled.');
    }
    stroke = null;
  }
  canvas.addEventListener('pointerup', () => finishStroke(true));
  canvas.addEventListener('pointercancel', () => finishStroke(false));

  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || event.shiftKey || event.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
    event.preventDefault();
    $('undo').click();
  });
  window.addEventListener('studyforge-image', event => {
    if (!(event.detail instanceof HTMLImageElement)) return;
    photo = event.detail;
    drawPhoto(event.detail);
    status('Generated image loaded; Undo restores your previous canvas.');
  });

  function restore(img) {
    snapshot();
    blank();
    ctx.drawImage(img, 0, 0);
    dirty = true;
  }

  return {canvas, restore, drawPhoto, isDirty: () => dirty};
}
