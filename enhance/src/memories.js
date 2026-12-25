const $ = (id) => document.getElementById(id);
async function store(action) {
  const db = await new Promise((ok, no) => {
    const req = indexedDB.open("studyfrog-studio", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("media", {
        keyPath: "id",
        autoIncrement: true,
      });
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction("media", "readwrite"),
        req = action(tx.objectStore("media"));
      tx.oncomplete = () => ok(req.result);
      tx.onabort = () => no(tx.error);
    });
  } finally {
    db.close();
  }
}
export function memories(current, accept, notice) {
  const list = $("library"),
    stage = $("story"),
    save = $("storeMedia"),
    play = $("playStory");
  const controller = new AbortController(),
    exportBtn = $("storyExport");
  exportBtn.disabled = false;
  exportBtn.onclick = async () => {
    const files = items.filter((i) => i.selected).map((i) => i.file);
    if (!files.length || files.length > 8)
      return notice("Select one to eight items.");
    if (files.reduce((t, f) => t + f.size, 0) > 128 * 1024 * 1024)
      return notice("Select less than 128 MB for one story.");
    reset();
    exportBtn.disabled = true;
    notice("Loading FFmpeg…");
    try {
      const { storyMovie } = await import("./video-engine.js");
      const movie = await storyMovie(files, notice, controller.signal);
      if (closed) return;
      const a = document.createElement("a");
      a.download = "StudyFrog-story.mp4";
      a.href = URL.createObjectURL(movie);
      urls.push(a.href);
      a.textContent = "Download story MP4";
      stage.replaceChildren(a);
      stage.hidden = false;
      play.textContent = "Close export";
      const edit = document.createElement("button");
      edit.textContent = "Open in video editor";
      edit.onclick = () => accept(movie, a.download);
      stage.append(edit);
      list.hidden = true;
      notice("Story ready");
    } catch (e) {
      if (!closed) notice(e.message || "Could not export story.");
    } finally {
      if (!closed) exportBtn.disabled = false;
    }
  };
  let urls = [],
    closed = false,
    timer,
    items = [];
  function reset() {
    clearTimeout(timer);
    stage.querySelector("video")?.pause();
    stage.replaceChildren();
    stage.hidden = true;
    list.hidden = false;
    play.textContent = "Play story";
  }
  function clear() {
    reset();
    list.replaceChildren();
    urls.forEach((url) => URL.revokeObjectURL(url));
    urls = [];
  }
  function preview(item) {
    const media = document.createElement(
      item.file.type.startsWith("video") ? "video" : "img",
    );
    media.src = item.url;
    media.playsInline = true;
    media.preload = "metadata";
    return media;
  }
  async function refresh() {
    try {
      const rows = await store((s) => s.getAll());
      if (closed) return;
      clear();
      items = rows;
      notice(
        items.length
          ? items.length + " saved on this device"
          : "No memories saved yet.",
      );
      for (const item of items.slice().reverse()) {
        if (item.bytes) {
          item.file = new File([item.bytes], item.name, { type: item.type });
          delete item.bytes;
        }
        item.url = URL.createObjectURL(item.file);
        urls.push(item.url);
        const card = document.createElement("article"),
          buttons = document.createElement("div");
        buttons.className = "actions";
        const label = document.createElement("label"),
          toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.onchange = () => (item.selected = toggle.checked);
        label.append(toggle, " Story");
        const open = document.createElement("button"),
          remove = document.createElement("button");
        open.textContent = "Open";
        open.onclick = () => accept(item.file, item.file.name);
        remove.textContent = "Delete";
        remove.onclick = async () => {
          if (!confirm("Delete this saved copy?")) return;
          try {
            await store((s) => s.delete(item.id));
            await refresh();
          } catch {
            notice("Delete failed.");
          }
        };
        buttons.append(open, remove);
        card.append(preview(item), label, buttons);
        list.append(card);
      }
    } catch {
      notice("Local storage unavailable. Check browser permissions.");
    }
  }
  save.disabled = !current;
  save.onclick = async () => {
    save.disabled = true;
    try {
      const file = await current();
      try {
        await store((s) => s.add({ file }));
      } catch (error) {
        // Some WebKit storage modes reject File/Blob structured clones.
        if (error?.name === "QuotaExceededError") throw error;
        const bytes = await file.arrayBuffer();
        await store((s) => s.add({ bytes, type: file.type, name: file.name }));
      }
      await refresh();
    } catch {
      notice("Could not save. Check available storage.");
      save.disabled = false;
    }
  };
  play.onclick = () => {
    if (!stage.hidden) return reset();
    const selected = items.filter((i) => i.selected);
    if (!selected.length) return notice("Select at least one story item.");
    list.hidden = true;
    stage.hidden = false;
    play.textContent = "Stop story";
    function next() {
      if (closed || stage.hidden) return;
      const item = selected.shift();
      if (!item) return reset();
      const media = preview(item);
      stage.replaceChildren(media);
      if (media.tagName === "VIDEO") {
        media.controls = true;
        media.onended = next;
        media.play().catch(() => notice("Tap Play to continue."));
      } else {
        timer = setTimeout(next, 4000);
        media.onclick = () => {
          clearTimeout(timer);
          next();
        };
      }
    }
    next();
  };
  refresh();
  return () => {
    closed = true;
    controller.abort();
    exportBtn.onclick = null;
    clear();
    items = [];
    save.onclick = play.onclick = null;
  };
}
