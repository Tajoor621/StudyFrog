const $ = (id) => document.getElementById(id);
export function connect(canvas, notice) {
  let pc,
    channel,
    stream,
    timer,
    closed = false;
  function starting() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (channel?.readyState !== "open") {
        reset();
        notice(
          "No direct connection. Try the same Wi-Fi or use device sharing.",
        );
      }
    }, 30000);
  }
  const log = $("messages"),
    incoming = $("incoming"),
    outgoing = $("outgoing");
  function reset() {
    clearTimeout(timer);
    channel?.close();
    pc?.close();
    stream?.getTracks().forEach((t) => t.stop());
    pc = channel = stream = null;
    $("friend").srcObject = null;
    $("friend").hidden =
      $("chat").hidden =
      $("answer").hidden =
      $("end").hidden =
        true;
    $("invite").disabled = $("join").disabled = $("call").disabled = false;
    incoming.value = outgoing.value = $("textMsg").value = "";
    log.replaceChildren();
  }
  reset();
  $("call").checked = false;
  function show(msg, own) {
    const row = document.createElement("p");
    row.textContent = own ? "You · " : "Friend · ";
    if (
      msg.kind === "photo" &&
      typeof msg.value === "string" &&
      msg.value.startsWith("data:image/jpeg;base64,")
    ) {
      const img = new Image();
      img.src = msg.value;
      row.append(img);
      setTimeout(() => row.remove(), 10000);
    } else if (
      msg.kind === "pin" &&
      Number.isFinite(msg.lat) &&
      Number.isFinite(msg.lon)
    ) {
      const a = document.createElement("a");
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.href =
        "https://www.openstreetmap.org/?mlat=" + msg.lat + "&mlon=" + msg.lon;
      a.textContent = "Open shared location";
      row.append(a);
    } else if (msg.kind === "text")
      row.append(String(msg.value).slice(0, 1000));
    else return;
    log.append(row);
    log.scrollTop = log.scrollHeight;
  }
  function send(msg) {
    try {
      channel.send(JSON.stringify(msg));
      show(msg, true);
    } catch {
      notice("Connection lost. Reconnect and try again.");
    }
  }
  function bind(ch) {
    channel = ch;
    ch.onopen = () => {
      clearTimeout(timer);
      $("chat").hidden = false;
      notice("Connected. Closing this panel ends the session.");
      incoming.value = outgoing.value = "";
      $("answer").hidden = true;
    };
    if (ch.readyState === "open") ch.onopen();
    ch.onmessage = (e) => {
      if (typeof e.data === "string" && e.data.length < 65000)
        try {
          show(JSON.parse(e.data), false);
        } catch {}
    };
    ch.onclose = () => {
      if (ch === channel) {
        reset();
        notice("Disconnected.");
      }
    };
  }
  function read(type) {
    const data = JSON.parse(atob(incoming.value.trim()));
    if (data.type !== type || typeof data.sdp !== "string")
      throw Error("Invalid code");
    return { type, sdp: data.sdp };
  }
  async function start(join) {
    $("invite").disabled = $("join").disabled = $("call").disabled = true;
    try {
      const offer = join ? read("offer") : null;
      const link = (pc = new RTCPeerConnection({ iceServers: [] }));
      link.onconnectionstatechange = () => {
        if (
          link === pc &&
          ["failed", "disconnected"].includes(link.connectionState)
        ) {
          reset();
          notice("Connection lost. Try again on the same Wi-Fi.");
        }
      };
      if ($("call").checked) {
        const media = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: true,
        });
        if (closed || pc !== link) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = media;
        stream.getTracks().forEach((t) => link.addTrack(t, stream));
      }
      link.ontrack = (e) => {
        if (link === pc) {
          $("friend").hidden = false;
          $("friend").srcObject = e.streams[0];
        }
      };
      if (join) {
        link.ondatachannel = (e) => bind(e.channel);
        await link.setRemoteDescription(offer);
      } else bind(link.createDataChannel("chat"));
      const gathered = new Promise((resolve) => {
        link.onicecandidate = (e) => {
          if (!e.candidate) resolve();
        };
        setTimeout(resolve, 4500);
      });
      await link.setLocalDescription(
        join ? await link.createAnswer() : await link.createOffer(),
      );
      await gathered;
      if (closed || link !== pc) return;
      if (!link.localDescription.sdp.includes("a=candidate:")) {
        reset();
        notice(
          "No direct network route. Check local network permission or use device sharing.",
        );
        return;
      }
      if (join) {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (link === pc && channel?.readyState !== "open") {
            reset();
            notice("Invitation expired. Try joining again.");
          }
        }, 120000);
      }
      outgoing.value = btoa(JSON.stringify(link.localDescription));
      incoming.value = "";
      $("answer").hidden = join;
      $("end").hidden = false;
      notice(
        join
          ? "Send your reply code to the host."
          : "Send your code, then paste the reply above Accept reply.",
      );
    } catch {
      reset();
      notice(
        "Session failed. Check the code, device permissions and browser support.",
      );
    }
  }
  $("invite").onclick = () => start(false);
  $("join").onclick = () => start(true);
  $("answer").onclick = async () => {
    try {
      await pc.setRemoteDescription(read("answer"));
      starting();
      notice("Connecting…");
    } catch {
      notice("Invalid reply code.");
    }
  };
  $("copyCode").onclick = async () => {
    try {
      await navigator.clipboard.writeText(outgoing.value);
      notice("Code copied.");
    } catch {
      outgoing.select();
      notice("Copy the selected code.");
    }
  };
  $("end").onclick = () => {
    reset();
    notice("Disconnected.");
  };
  $("send").onsubmit = (e) => {
    e.preventDefault();
    const value = $("textMsg").value.trim();
    if (value) send({ kind: "text", value });
    $("textMsg").value = "";
  };
  $("sendPhoto").disabled = !canvas;
  $("sendPhoto").onclick = () => {
    if (!confirm("Share a small preview of the current photo with this peer?"))
      return;
    const thumb = document.createElement("canvas"),
      r = Math.min(1, 280 / Math.max(canvas.width, canvas.height));
    thumb.width = canvas.width * r;
    thumb.height = canvas.height * r;
    thumb.getContext("2d").drawImage(canvas, 0, 0, thumb.width, thumb.height);
    send({ kind: "photo", value: thumb.toDataURL("image/jpeg", 0.55) });
  };
  $("pin").onclick = () => {
    const active = channel;
    if (
      !navigator.geolocation ||
      !confirm("Send your current location once to this peer?")
    )
      return;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (active === channel && !closed)
          send({ kind: "pin", lat: coords.latitude, lon: coords.longitude });
      },
      () => notice("Location unavailable."),
      { timeout: 10000 },
    );
  };
  return () => {
    closed = true;
    reset();
  };
}
