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
  bar.hidden = t === undefined;
  bar.value = t || 0;
}
function lock(value) {
  busy = value;
  file.disabled = value;
  document.querySelector("fieldset").disabled = value;
  for (const id of ["photo", "video", "open"]) $(id).disabled = value;
  go.disabled = value || !source;
}
function clear() {
  if (save.href.startsWith("blob:")) URL.revokeObjectURL(save.href);
  save.hidden = $("after").hidden = $("split").hidden = true;
}
function showImage(img, sample = false) {
  const c = document.createElement("canvas");
  c.width = sample ? 480 : img.width;
  c.height = sample ? 320 : img.height;
  if (c.width * c.height > 16777216) throw Error("Choose a photo under 16 MP.");
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
}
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
  URL.revokeObjectURL(sourceURL);
  player.removeAttribute("src");
  player.load();
  player.hidden = $("empty").hidden = true;
  $("size").textContent = "";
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
        player.onloadedmetadata = resolve;
        player.onerror = () => reject(Error("Unsupported video"));
        player.src = sourceURL;
      });
      metadata = {
        videoWidth: player.videoWidth,
        videoHeight: player.videoHeight,
        duration: player.duration,
      };
      player.hidden = false;
      $("size").textContent = player.videoWidth + " × " + player.videoHeight;
    } else {
      const img = await createImageBitmap(
        input || (await (await fetch("sample.jpg")).blob()),
      );
      const c = showImage(img, !input);
      img.close();
      canvas.width = c.width;
      canvas.height = c.height;
      canvas.getContext("2d").drawImage(c, 0, 0);
      $("size").textContent = c.width + " × " + c.height;
      if (!input) compare("result.png");
    }
    source = input || true;
    status(input ? "Ready" : "ESRGAN Slim · 2× sample");
  } catch (e) {
    status(e.message);
  } finally {
    lock(false);
  }
}
for (const id of ["photo", "video"])
  $(id).onclick = () => {
    video = id === "video";
    $("photo").setAttribute("aria-pressed", !video);
    $("video").setAttribute("aria-pressed", video);
    $("compare").hidden = $("photos").hidden = video;
    $("videos").hidden = !video;
    file.accept = id === "photo" ? "image/*" : "video/*";
    $("open").lastChild.textContent = "Upload " + id;
    go.textContent = "✦　Enhance " + id;
    load();
  };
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
go.onclick = async () => {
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
      ).render(source, metadata, $("mode").value, status);
    } else {
      let out;
      if ($("cloud").checked) {
        status("Connecting to public Space…", 0);
        try {
          const { remote } = await import("./cloud.js");
          const image = await Promise.race([
            remote(canvas, $("space").selectedIndex),
            new Promise((_, reject) => setTimeout(reject, 45000)),
          ]);
          out = showImage(image);
          image.close();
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
    save.hidden = false;
    if (video) player.src = save.href;
    else compare(save.href);
    status(fallback ? "Complete · local fallback" : "Complete");
  } catch (e) {
    status(e.message || String(e));
  } finally {
    lock(false);
    await engine?.dispose();
  }
};
load();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
