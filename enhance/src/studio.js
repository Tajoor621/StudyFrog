import { editor } from "./editor.js";
import { camera } from "./camera.js";
import { memories } from "./memories.js";
import { connect } from "./connect.js";
const $ = (id) => document.getElementById(id);
const icons = {
  Camera: "M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  Edit: "M4 16 16 4l4 4L8 20H4z M13 7l4 4M12 20h9",
  Generate: "M10 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z M19 2v6M16 5h6",
  Memories: "M4 8h16v13H4zM6 5h12M8 2h8M4 18l5-5 4 4 3-3 4 4",
  Connect: "M3 4h18v13H10l-6 4v-4H3z M7 9h10M7 13h6",
};
export function studio(state, load) {
  const modal = $("studio"),
    notice = (m) => ($("notice").textContent = m);
  let dispose,
    serial = 0;
  $("dismiss").onclick = () => modal.close();
  function cleanup() {
    serial++;
    dispose?.();
    dispose = null;
  }
  window.addEventListener("pagehide", () => {
    modal.close();
    cleanup();
  });
  modal.onclose = () => {
    if (!modal.open) cleanup();
  };
  for (const [key, path] of Object.entries(icons)) {
    const btn = document.createElement("button");
    btn.id = "tool" + key;
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
      path +
      '"/></svg>' +
      key;
    $("tools").append(btn);
    btn.onclick = () => {
      const { input, photo } = state();
      if (key === "Edit" && !photo) {
        $("videos").scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      cleanup();
      const id = ++serial;
      const accept = (blob, name) => {
        if (serial !== id || !modal.open) return;
        modal.close();
        load(new File([blob], name || "Studio", { type: blob.type }));
      };
      for (const panel of modal.querySelectorAll("section"))
        panel.hidden = panel.id !== key.toLowerCase() + "Panel";
      $("panelTitle").textContent = key;
      notice("");
      modal.showModal();
      modal.scrollTop = 0;
      if (key === "Camera") dispose = camera(accept, notice);
      if (key === "Edit") dispose = editor(photo, accept, notice);
      if (key === "Memories") dispose = memories(input, accept, notice);
      if (key === "Connect") dispose = connect(photo, notice);
      if (key === "Generate") {
        const button = $("create");
        button.disabled = false;
        $("generator").onchange = () => {
          $("localGen").hidden = $("generator").value !== "local";
          $("remoteGen").hidden = !$("localGen").hidden;
        };
        button.onclick = async () => {
          const local = $("generator").value === "local",
            prompt = $("promptText").value.trim();
          if (!local && !prompt)
            return notice("Write an image description first.");
          button.disabled = true;
          notice(local ? "Loading SketchRNN…" : "Waiting for public GPU…");
          try {
            const blob = local
              ? await (
                  await import("./ai-photo.js")
                ).sketch(
                  $("subject").value,
                  $("lineColor").value,
                  $("paper").value,
                  (m) => {
                    if (id === serial) notice(m);
                  },
                )
              : await Promise.race([
                  (await import("./cloud.js")).generate(prompt),
                  new Promise((_, reject) => setTimeout(reject, 75000)),
                ]);
            if (!blob?.size) throw Error("No image returned.");
            accept(blob, local ? "Sketch.png" : "FLUX image");
          } catch (e) {
            if (serial === id)
              notice(
                local
                  ? e.message
                  : "Public generator unavailable. Try again later or choose on-device SketchRNN.",
              );
          } finally {
            if (id === serial) button.disabled = false;
          }
        };
      }
    };
  }
}
