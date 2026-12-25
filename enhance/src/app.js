import { studio } from "./studio.js";
import { decodeImage, drawPhoto } from "./media.js";
import { tune } from "./pixel-kernels.js";
const $ = (id) => document.getElementById(id);
const canvas = $("before"),
  player = $("player"),
  file = $("file"),
  go = $("go"),
  save = $("save"),
  bar = document.querySelector("progress");
let metadata,
  video = false,
  source,
  sourceURL,
  busy = false;
const sliders = ["Sharpen", "Structure", "Shadows", "Highlights"].map(
  (name, i) => {
    const label = document.createElement("label");
    label.innerHTML =
      name +
      '<input type="range" min="' +
      (i < 2 ? 0 : -100) +
      '" max="100" value="0"><output>0</output>';
    $("tuning").append(label);
    const range = label.querySelector("input");
    range.oninput = () => (label.lastChild.value = range.value);
    return range;
  },
);
$("reset").onclick = () =>
  sliders.forEach((r) => {
    r.value = 0;
    r.oninput();
  });
$("cloud").onchange = () => ($("online").hidden = !$("cloud").checked);
$("slider").oninput = () =>
  $("compare").style.setProperty("--pos", $("slider").value + "%");
function status(text, t) {
  $("message").textContent = text;
  if (busy && source && t !== undefined)
    go.textContent = text + " " + Math.round(Math.min(1, t) * 100) + "%";
  bar.hidden = t === undefined;
  bar.value = t || 0;
}
function lock(value) {
  busy = value;
  if (!value) go.textContent = video ? "✦　Enhance video" : "✦　Enhance photo";
  file.disabled = value;
  for (const btn of $("tools").children) btn.disabled = value;
  $("toolEdit").disabled = value || !source;
  $("exportPhoto").hidden = video;
  $("exportPhoto").disabled = value || !source;
  document.querySelector("fieldset").disabled = value;
  for (const id of ["photo", "video", "open"]) $(id).disabled = value;
  checkFit();
}
let exported;
function clear() {
  exported = null;
  $("share").hidden = true;
  $("share").onclick = null;
  $("after").removeAttribute("src");
  if (save.href.startsWith("blob:")) URL.revokeObjectURL(save.href);
  save.hidden = $("after").hidden = $("split").hidden = true;
}
const maxPixels = 16777216;
function scale() {
  return Number($("model").value.slice(-1)) || 1;
}
function needsFit() {
  return canvas.width * canvas.height * scale() ** 2 > maxPixels;
}
function checkFit() {
  const fit = !video && source && needsFit();
  $("fit").hidden = !fit;
  $("dimensions").textContent =
    "This scale exceeds 16 MP. Resize the working copy or choose a smaller scale. Your file stays unchanged.";
  go.disabled = busy || !source || (fit && !$("cloud").checked);
}
$("model").onchange = checkFit;
$("cloud").addEventListener("change", checkFit);
$("resize").onclick = async () => {
  lock(true);
  clear();
  try {
    const img = await decodeImage(source);
    try {
      drawPhoto(img, canvas, maxPixels / scale() ** 2);
    } finally {
      img.close();
    }
    $("size").textContent = canvas.width + " × " + canvas.height;
    status("Resized working copy");
  } catch (e) {
    status(e.message);
  } finally {
    lock(false);
  }
};
function offerShare(blob) {
  if (!navigator.share || !navigator.canShare) return;
  try {
    const files = [new File([blob], save.download, { type: blob.type })];
    if (!navigator.canShare({ files })) return;
    $("share").hidden = false;
    $("share").onclick = async () => {
      try {
        await navigator.share({ files });
      } catch (e) {
        if (e.name !== "AbortError")
          status("Sharing unavailable. Use Download instead.");
      }
    };
  } catch {
    /* Download remains available on old browsers. */
  }
}
let installEvent;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvent = e;
  $("prompt").hidden = false;
});
$("prompt").onclick = async () => {
  $("prompt").hidden = true;
  await installEvent.prompt();
  installEvent = null;
};
window.addEventListener("appinstalled", () => ($("install").hidden = true));
if (navigator.standalone) $("install").hidden = true;
function compare(url) {
  $("after").src = url;
  $("after").hidden = $("split").hidden = false;
  $("slider").value = 50;
  $("slider").oninput();
}
async function load(input) {
  lock(true);
  clear();
  source = null;
  canvas.width = 0;
  URL.revokeObjectURL(sourceURL);
  player.removeAttribute("src");
  player.load();
  player.hidden = $("empty").hidden = true;
  $("size").textContent = "";
  $("cloud").checked = false;
  $("online").hidden = true;
  $("name").textContent =
    input?.name || (video ? "Video" : "Alpine lake · Sample");
  try {
    if (video) {
      $("empty").hidden = !!input;
      if (!input) return status("Choose a local clip");
      if (input.size > 128 * 1024 * 1024)
        throw Error("Choose a clip under 128 MB.");
      sourceURL = URL.createObjectURL(input);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(Error("Video timed out. Try an H.264 MP4.")),
          15000,
        );
        player.onloadedmetadata = () => {
          clearTimeout(timer);
          resolve();
        };
        player.onerror = () => {
          clearTimeout(timer);
          reject(Error("Unsupported video. Try an H.264 MP4."));
        };
        player.src = sourceURL;
        player.load();
      });
      player.onloadedmetadata = player.onerror = null;
      if (!player.videoWidth) throw Error("Choose a playable video clip.");
      metadata = {
        videoWidth: player.videoWidth,
        videoHeight: player.videoHeight,
        duration: Number.isFinite(player.duration) ? player.duration : 30,
      };
      $("start").value = 0;
      $("finish").value = "";
      $("finish").placeholder = Number.isFinite(player.duration)
        ? player.duration.toFixed(2)
        : "End";
      $("speed").value = "1";
      $("turn").value = "";
      $("mute").checked = false;
      player.hidden = false;
      $("size").textContent = player.videoWidth + " × " + player.videoHeight;
    } else {
      const img = await decodeImage(
        input || (await (await fetch("sample.jpg")).blob()),
      );
      const original = img.width;
      try {
        drawPhoto(img, canvas, input ? maxPixels : 480 * 320);
      } finally {
        img.close();
      }
      $("size").textContent =
        (input && original !== canvas.width ? "Fitted · " : "") +
        canvas.width +
        " × " +
        canvas.height;
      if (!input) compare("result.png");
    }
    source = input || true;
    status(input ? "Ready" : "ESRGAN Slim · 2× sample");
  } catch (e) {
    if (video) $("empty").hidden = false;
    status(e.message);
  } finally {
    lock(false);
  }
}
function switchMode(id, input) {
  video = id === "video";
  $("photo").setAttribute("aria-pressed", !video);
  $("video").setAttribute("aria-pressed", video);
  $("compare").hidden = $("photos").hidden = video;
  $("videos").hidden = !video;
  file.accept = id === "photo" ? "image/*" : "video/*";
  $("open").lastChild.textContent = "Upload " + id;
  go.textContent = "✦　Enhance " + id;
  return load(input);
}

for (const id of ["photo", "video"])
  $(id).onclick = () => {
    if (video !== (id === "video")) switchMode(id);
  };
studio(
  () => ({
    photo: !video && source ? canvas : null,
    input: source
      ? async () => {
          if (exported) return exported;
          if (video) return source;
          const blob = await new Promise((resolve) => canvas.toBlob(resolve));
          if (!blob) throw Error("Canvas unavailable");
          return new File([blob], "Photo.png", { type: blob.type });
        }
      : null,
  }),
  (input) =>
    switchMode(input.type.startsWith("video/") ? "video" : "photo", input),
);
$("open").onclick = $("empty").onclick = () => file.click();
file.onchange = () => {
  if (file.files.length) load(file.files[0]);
  file.value = "";
};
document.ondragover = (e) => e.preventDefault();
document.ondrop = (e) => {
  e.preventDefault();
  if (!busy && e.dataTransfer.files.length) load(e.dataTransfer.files[0]);
};
go.onclick = () => processMedia(false);
$("exportPhoto").onclick = () => processMedia(true);
async function processMedia(manual) {
  lock(true);
  clear();
  let engine,
    blob,
    fallback = false;
  try {
    let ext = video ? "mp4" : $("format").value.toLowerCase();
    if (video) {
      player.pause();
      blob = await (
        await import("./video-engine.js")
      ).render(source, metadata, $("mode").value, status, {
        start: +$("start").value,
        end: $("finish").value ? +$("finish").value : null,
        mute: $("mute").checked,
        speed: +$("speed").value,
        turn: $("turn").value,
      });
    } else {
      let out;
      if (manual)
        out = drawPhoto(canvas, document.createElement("canvas"), maxPixels);
      else if ($("cloud").checked) {
        status("Connecting to public Space…", 0);
        try {
          const { remote } = await import("./cloud.js");
          const image = await Promise.race([
            remote(canvas, $("space").selectedIndex),
            new Promise((_, reject) => setTimeout(reject, 45000)),
          ]);
          try {
            if (image.width * image.height > maxPixels)
              throw Error("Cloud image too large");
            out = drawPhoto(image, document.createElement("canvas"), maxPixels);
          } finally {
            image.close();
          }
        } catch {
          fallback = true;
        }
      }
      if (!out) {
        const key = $("model").value,
          scale = Number(key.at(-1)) || 1;
        if (canvas.width * canvas.height * scale * scale > 16777216)
          throw Error("Output exceeds 16 MP. Choose a smaller photo or scale.");
        const report = (m, t) =>
          status((fallback ? "Cloud unavailable · local · " : "") + m, t);
        report("Loading AI…", 0);
        engine = await (await import("./ai-photo.js")).session(key, report);
        out = await engine.run(canvas);
      }
      await tune(
        out,
        sliders.map((r) => +r.value),
        status,
      );
      blob = await new Promise((resolve) =>
        out.toBlob(resolve, "image/" + ext, 0.97),
      );
      $("size").textContent =
        canvas.width +
        " × " +
        canvas.height +
        " → " +
        out.width +
        " × " +
        out.height;
      out.width = 0;
    }
    if (!blob?.size) throw Error("Export failed. Try a smaller file.");
    save.href = URL.createObjectURL(blob);
    save.download = "StudyFrog." + ext;
    save.textContent = "Download " + ext.toUpperCase();
    exported = new File([blob], save.download, { type: blob.type });
    save.hidden = false;
    offerShare(blob);
    if (video) player.src = save.href;
    else compare(save.href);
    status(fallback ? "Complete · local fallback" : "Complete");
  } catch (e) {
    status(e.message || String(e));
  } finally {
    lock(false);
    await engine?.dispose();
  }
}
load();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
