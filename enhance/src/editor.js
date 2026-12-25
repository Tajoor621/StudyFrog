const $ = (id) => document.getElementById(id);
export function editor(source, accept, notice) {
  const art = $("art"),
    history = [],
    future = [];
  let sticker = "🌟",
    drawing;
  function render(target = art) {
    const max = target === art ? 1100 : Infinity;
    const temp = document.createElement("canvas");
    const scale = Math.min(1, max / Math.max(source.width, source.height));
    temp.width = Math.round(source.width * scale);
    temp.height = Math.round(source.height * scale);
    temp.getContext("2d").drawImage(source, 0, 0, temp.width, temp.height);
    for (const action of history) {
      const w = temp.width,
        h = temp.height,
        ctx = temp.getContext("2d");
      if (action.op) {
        const next = document.createElement("canvas"),
          p = next.getContext("2d");
        next.width =
          action.op === "rotate"
            ? h
            : action.ratio
              ? Math.max(1, Math.round(Math.min(w, h * action.ratio)))
              : w;
        next.height =
          action.op === "rotate"
            ? w
            : action.ratio
              ? Math.max(1, Math.round(Math.min(h, w / action.ratio)))
              : h;
        p.translate(next.width / 2, next.height / 2);
        if (action.op === "rotate") p.rotate(Math.PI / 2);
        if (action.op === "mirror") p.scale(-1, 1);
        p.drawImage(temp, -w / 2, -h / 2);
        temp.width = next.width;
        temp.height = next.height;
        temp.getContext("2d").drawImage(next, 0, 0);
        next.width = 0;
        continue;
      }
      const { points, color, size, text } = action;
      ctx.save();
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.strokeStyle = ctx.fillStyle = color;
      const unit = (Math.min(w, h) * size) / 100;
      if (text) {
        ctx.font = "bold " + Math.max(1, unit * 1.6) + "px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "#000";
        ctx.shadowBlur = unit / 10;
        ctx.fillText(text, points[0][0] * w, points[0][1] * h, w * 0.96);
      } else {
        ctx.lineWidth = unit * 0.14;
        ctx.beginPath();
        for (const [x, y] of points) ctx.lineTo(x * w, y * h);
        if (points.length === 1)
          ctx.lineTo(points[0][0] * w + 0.01, points[0][1] * h);
        ctx.stroke();
      }
      ctx.restore();
    }
    target.width = temp.width;
    target.height = temp.height;
    target.getContext("2d").drawImage(temp, 0, 0);
    temp.width = 0;
    $("undo").disabled = !history.length;
    $("redo").disabled = !future.length;
    return target;
  }
  function push(action) {
    history.push(action);
    future.length = 0;
    render();
  }
  $("rotate").onclick = () => push({ op: "rotate" });
  $("mirror").onclick = () => push({ op: "mirror" });
  $("crop").onchange = () => {
    if (+$("crop").value) push({ op: "crop", ratio: +$("crop").value });
    $("crop").selectedIndex = 0;
  };
  $("undo").onclick = () => {
    future.push(history.pop());
    render();
  };
  $("redo").onclick = () => {
    history.push(future.pop());
    render();
  };
  $("brush").onchange = () => {
    $("caption").hidden = $("brush").value !== "Caption";
    $("emoji").hidden = $("brush").value !== "Sticker";
  };
  $("emoji").replaceChildren();
  for (const symbol of [
    "🌟",
    "❤️",
    "🔥",
    "🐸",
    "🪐",
    "🌸",
    "✨",
    "😎",
    "🦋",
    "🌈",
  ]) {
    const btn = document.createElement("button");
    btn.textContent = symbol;
    btn.onclick = () => {
      sticker = symbol;
      notice("Tap to place " + symbol);
    };
    $("emoji").append(btn);
  }
  function point(e) {
    const r = art.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }
  art.onpointerdown = (e) => {
    if (!e.isPrimary) return;
    const mode = $("brush").value,
      text =
        mode === "Caption"
          ? $("caption").value.trim()
          : mode === "Sticker"
            ? sticker
            : null;
    if (text === "") return notice("Enter a caption first.");
    const action = {
      text,
      size: +$("weight").value,
      color: $("ink").value,
      points: [point(e)],
    };
    push(action);
    if (!text) {
      drawing = action;
      art.setPointerCapture(e.pointerId);
    }
  };
  art.onpointermove = (e) => {
    if (drawing && e.isPrimary) {
      drawing.points.push(point(e));
      render();
    }
  };
  art.onpointerup =
    art.onpointercancel =
    art.onlostpointercapture =
      () => (drawing = null);
  $("apply").onclick = async () => {
    const result = render(document.createElement("canvas"));
    const blob = await new Promise((resolve) => result.toBlob(resolve));
    result.width = 0;
    if (blob) accept(blob, "Edit.png");
    else notice("Canvas memory exhausted. Try a smaller photo.");
  };
  render();
  return () => {
    art.width = 0;
    history.length = future.length = 0;
  };
}
