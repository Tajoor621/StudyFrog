const $ = (id) => document.getElementById(id);
const stop = (stream) => stream?.getTracks().forEach((t) => t.stop());
function paint(ctx, box, lens) {
  const { originX: x, originY: y, width: w, height: h } = box;
  ctx.save();
  ctx.translate(x + w / 2, y + h * 0.36);
  ctx.scale(w / 100, h / 100);
  if (lens === "Shades") {
    ctx.fillStyle = "#14172a";
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-48, -2);
    ctx.lineTo(48, -2);
    ctx.stroke();
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 21, 4, 18, 13, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = "#adf7d6";
      ctx.fillRect(side * 21 - 9, -2, 9, 2);
      ctx.fillStyle = "#14172a";
    }
  } else {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "64px sans-serif";
    if (lens === "Crown") ctx.fillText("👑", 0, -43);
    else {
      ctx.font = "32px sans-serif";
      ctx.fillText("❤️", -21, 0);
      ctx.fillText("❤️", 21, 0);
    }
  }
  ctx.restore();
}
export function camera(accept, notice) {
  const feed = $("feed"),
    live = $("live"),
    ctx = live.getContext("2d"),
    record = $("record"),
    lens = $("lens");
  let stream,
    recorder,
    audio,
    frame,
    detector,
    ended = false,
    front = true,
    sequence = 0,
    last = 0,
    faces = [],
    timer,
    output;
  lens.value = "";
  record.textContent = "Record clip";
  $("mic").checked = false;
  function controls(active) {
    $("snap").disabled = $("flipCamera").disabled = $("mic").disabled = active;
    record.disabled = !stream || !window.MediaRecorder || !live.captureStream;
  }
  function draw(time) {
    if (ended || !stream) return;
    frame = requestAnimationFrame(draw);
    if (feed.readyState < 2) return;
    ctx.save();
    if (front) {
      ctx.translate(live.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(feed, 0, 0, live.width, live.height);
    ctx.restore();
    if (lens.value && detector) {
      if (time - last > 100) {
        last = time;
        try {
          faces = detector.detectForVideo(live, time).detections;
        } catch {
          lens.value = "";
          notice("Lens unavailable. Camera still active.");
        }
      }
      for (const f of faces) paint(ctx, f.boundingBox, lens.value);
    }
  }
  async function start() {
    const id = ++sequence;
    cancelAnimationFrame(frame);
    stop(stream);
    stream = null;
    controls(true);
    faces = [];
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: front ? "user" : "environment",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      if (ended || id !== sequence) {
        stop(media);
        return;
      }
      stream = media;
      feed.srcObject = media;
      await feed.play();
      if (ended || id !== sequence) return;
      live.width = feed.videoWidth;
      live.height = feed.videoHeight;
      frame = requestAnimationFrame(draw);
      controls(false);
      notice("");
    } catch {
      stop(stream);
      stream = null;
      controls(true);
      $("flipCamera").disabled = false;
      notice(
        "Allow camera access in browser settings or use the phone camera below.",
      );
    }
  }
  $("flipCamera").onclick = () => {
    front = !front;
    start();
  };
  lens.onchange = async () => {
    if (!lens.value || detector) return;
    lens.disabled = true;
    notice("Loading face detector…");
    try {
      const { FaceDetector, FilesetResolver } =
        await import("@mediapipe/tasks-vision");
      const d = await FaceDetector.createFromOptions(
        await FilesetResolver.forVisionTasks(
          new URL("vision", location.href).href,
        ),
        {
          baseOptions: {
            modelAssetPath: new URL("face.tflite", location.href).href,
          },
          runningMode: "VIDEO",
        },
      );
      if (ended) {
        d.close();
        return;
      }
      detector = d;
      notice("Face tracking on device");
    } catch {
      lens.value = "";
      notice("Could not load face tracking. Check your connection.");
    } finally {
      lens.disabled = false;
    }
  };
  $("snap").onclick = () =>
    live.toBlob(
      (blob) => {
        if (!ended && blob) accept(blob, "Camera.jpg");
      },
      "image/jpeg",
      0.95,
    );
  function finish() {
    clearTimeout(timer);
    stop(audio);
    stop(output);
    controls(false);
    record.textContent = "Record clip";
  }
  record.onclick = async () => {
    if (recorder?.state === "recording") {
      recorder.stop();
      return;
    }
    controls(true);
    record.disabled = true;
    try {
      output = live.captureStream(24);
      if ($("mic").checked) {
        audio = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (ended) {
          stop(audio);
          return;
        }
        output.addTrack(audio.getAudioTracks()[0]);
      }
      const mimeType = [
        "video/mp4",
        "video/webm;codecs=vp8",
        "video/webm",
      ].find((t) => MediaRecorder.isTypeSupported(t));
      recorder = new MediaRecorder(output, mimeType ? { mimeType } : undefined);
      const chunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        finish();
        if (!ended && chunks.length) {
          const type = chunks[0].type.split(";")[0];
          accept(
            new Blob(chunks, { type }),
            "Camera." + (type === "video/mp4" ? "mp4" : "webm"),
          );
        } else if (!ended) notice("No frames captured. Try phone video.");
      };
      recorder.start();
      record.disabled = false;
      record.textContent = "Stop recording";
      timer = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 30000);
    } catch {
      finish();
      notice(
        "Recording unavailable. Check microphone access or use phone video.",
      );
    }
  };
  for (const kind of ["Photo", "Video"])
    $("native" + kind).onclick = () => {
      $("native").accept = kind === "Photo" ? "image/*" : "video/*";
      $("native").value = "";
      $("native").click();
    };
  $("native").onchange = () => {
    const f = $("native").files[0];
    if (f) accept(f, f.name);
  };
  start();
  return () => {
    ended = true;
    cancelAnimationFrame(frame);
    if (recorder?.state === "recording") recorder.stop();
    finish();
    stop(stream);
    feed.srcObject = null;
    detector?.close();
    live.width = 0;
  };
}
