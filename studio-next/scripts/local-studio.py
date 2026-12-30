#!/usr/bin/env python3
"""Install and supervise the free, loopback-only Studio stack on Python 3.11/3.12."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import secrets
import signal
import shutil
import subprocess
import sys
import time
import urllib.request
import venv

STUDIO = Path(__file__).resolve().parents[1]
REPO = STUDIO.parent
HOME = STUDIO / ".local-engines"
COMFY = HOME / "ComfyUI"
COMFY_REV = "30c259cac8c08ff8d015f9aff3151cb525c9b702"  # v0.3.76
SD15 = ("models/checkpoints/v1-5-pruned-emaonly-fp16.safetensors",
        "https://huggingface.co/Comfy-Org/stable-diffusion-1.5/resolve/4fddeb7f9096623f1b77f4708feb96126a08a0cf/v1-5-pruned-emaonly-fp16.safetensors",
        "e9476a13728cd75d8279f6ec8bad753a66a1957ca375a1464dc63b37db6e3916")
ESRGAN = ("models/upscale_models/RealESRGAN_x4plus.pth",
          "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth",
          "4fa0d38905f75ac06eb49a7951b426670021be3018265fd191d2125df9d682f1")
MODEL_LTX = "Lightricks/LTX-Video-0.9.5"
LTX_REV = "e58e28c39631af4d1468ee57a853764e11c1d37e"
PYTHON = HOME / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
LTX_PYTHON = HOME / "ltx-venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
NPM = "npm.cmd" if os.name == "nt" else "npm"
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
PWA_TOKEN = HOME / "pwa-pairing-code.txt"


def run(*args, cwd=None, env=None):
    subprocess.run([str(x) for x in args], cwd=cwd, env=env, check=True)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def download(base, spec):
    relative, url, expected = spec
    target = base / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and digest(target) == expected:
        print("Verified existing", target.name, flush=True)
        return
    partial = target.with_name(target.name + ".part")
    print("Downloading", target.name, "(one-time)", flush=True)
    # HTTPS only, SHA-256 verified before replacing any installed model.
    try:
        with urllib.request.urlopen(url, timeout=60) as source, partial.open("wb") as output:
            if source.geturl().split(":", 1)[0] != "https":
                raise RuntimeError("Non-HTTPS model redirect refused")
            written = 0
            while block := source.read(1024 * 1024):
                output.write(block)
                written += len(block)
                if written % (128 * 1024 * 1024) == 0:
                    print(f"  {written // (1024 * 1024)} MiB downloaded", flush=True)
        if digest(partial) != expected:
            raise RuntimeError("Model checksum mismatch: " + target.name)
        partial.replace(target)
    finally:
        partial.unlink(missing_ok=True)


def tool(name):
    if not shutil.which(name):
        raise RuntimeError(f"Install {name} and add it to PATH (see FREE-SETUP.md).")


def select_device(device):
    if device != "auto":
        return device
    if sys.platform == "darwin" and platform.machine() == "arm64":
        return "mps"
    if shutil.which("nvidia-smi"):
        supported = subprocess.run(["nvidia-smi", "-L"], capture_output=True).returncode == 0
        if supported:
            return "cuda"
    return "cpu"


def pip(python, *args):
    run(python, "-m", "pip", "install", *args)


def install(args):
    if not args.accept_model_licenses:
        raise RuntimeError("Review the linked model licenses in FREE-SETUP.md, then use --accept-model-licenses.")
    for name in ("git", "node", NPM, "ffmpeg"):
        tool(name)
    if not (3, 11) <= sys.version_info[:2] <= (3, 12):
        raise RuntimeError("Use Python 3.11 or 3.12.")
    if int(subprocess.check_output(["node", "-p", "process.versions.node.split('.')[0]"], text=True)) < 24:
        raise RuntimeError("Install Node.js 24.")
    device = select_device(args.device)
    if args.with_ltx and device != "cuda":
        raise RuntimeError("LTX needs a CUDA GPU. Omit --with-ltx to use real CPU camera video.")
    HOME.mkdir(exist_ok=True)
    if not COMFY.exists():
        run("git", "clone", "--depth", "1", "--branch", "v0.3.76", "https://github.com/Comfy-Org/ComfyUI.git", COMFY)
    if subprocess.check_output(["git", "-C", str(COMFY), "rev-parse", "HEAD"], text=True).strip() != COMFY_REV:
        raise RuntimeError("ComfyUI checkout differs from the pinned revision. Move it aside before setup.")
    if not PYTHON.exists():
        venv.EnvBuilder(with_pip=True).create(PYTHON.parent.parent)
    torch_args = ["torch==2.8.0", "torchvision==0.23.0", "torchaudio==2.8.0"]
    if device in ("cpu", "cuda") and sys.platform != "darwin":
        torch_args += ["--index-url", "https://download.pytorch.org/whl/" + ("cu128" if device == "cuda" else "cpu")]
    pip(PYTHON, *torch_args)
    pip(PYTHON, "-r", str(COMFY / "requirements.txt"), "transformers==4.57.1", "requests==2.32.5")
    download(COMFY, SD15)
    download(COMFY, ESRGAN)
    run(NPM, "ci", cwd=STUDIO)
    if args.with_ltx:
        if not LTX_PYTHON.exists():
            venv.EnvBuilder(with_pip=True).create(LTX_PYTHON.parent.parent)
        # Match the repository's native engine environment.
        pip(LTX_PYTHON, "-r", str(REPO / "engine/requirements-models.txt"), "huggingface_hub")
        run(LTX_PYTHON, "-c", "import torch; from diffusers import LTXImageToVideoPipeline; assert torch.cuda.is_available(), 'CUDA is not available'")
        run(LTX_PYTHON, "-c", "from huggingface_hub import snapshot_download; import sys; snapshot_download(sys.argv[1], revision=sys.argv[3], local_dir=sys.argv[2], allow_patterns=['model_index.json','scheduler/*','text_encoder/*.json','text_encoder/*.safetensors','tokenizer/*','transformer/*.json','transformer/*.safetensors','vae/*.json','vae/*.safetensors','*.txt','README.md'])", MODEL_LTX, HOME / "ltx-model", LTX_REV)
    (HOME / "configuration.json").write_text(json.dumps({"device": device, "ltx": args.with_ltx}), encoding="utf-8")
    print("Setup complete. Run python scripts/local-studio.py start", flush=True)


def wait_http(url, child, timeout=180):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if child.poll() is not None:
            raise RuntimeError(f"Engine stopped before becoming ready: {url}")
        try:
            with OPENER.open(url, timeout=2) as response:
                if response.status == 200:
                    return
        except OSError:
            pass
        time.sleep(1)
    raise RuntimeError(f"Engine did not start: {url}")


def pairing_code():
    HOME.mkdir(exist_ok=True)
    if not PWA_TOKEN.exists():
        # A private code survives restarts; remove the ignored file on the computer to rotate it.
        try:
            fd = os.open(PWA_TOKEN, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as stream:
                stream.write(secrets.token_urlsafe(32))
        except FileExistsError:
            pass
    return PWA_TOKEN.read_text(encoding="utf-8").strip()


def start(args):
    def stop(_signum, _frame):
        raise KeyboardInterrupt()
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    configuration = json.loads((HOME / "configuration.json").read_text(encoding="utf-8"))
    device = configuration["device"]
    if not PYTHON.exists() or not all((COMFY/s[0]).is_file() for s in (SD15, ESRGAN)):
        raise RuntimeError("Run setup first.")
    children = []
    # Run only on loopback, no cloud API, and no inherited mock/proxy settings.
    env = os.environ.copy()
    env.update(IMAGE_COMFYUI_ORIGIN="http://127.0.0.1:8188", IMAGE_COMFYUI_PROFILE="sd15",
               IMAGE_COMFYUI_TIMEOUT_MS="1800000", IMAGE_COMFYUI_TARGETED_CANCEL="1", ENHANCE_UPSCALE_MODEL=Path(ESRGAN[0]).name,
               VIDEO_ENABLE_MOCK="", VIDEO_FREE_PROXY_ORIGIN="", VIDEO_LOCAL_ORIGIN="", VIDEO_LOCAL_KIND="",
               VIDEO_LOCAL_TIMEOUT_MS="1800000", HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1",
               NEXT_TELEMETRY_DISABLED="1", STUDYFORGE_BIND="127.0.0.1")
    if device == "cpu":
        env.setdefault("OMP_NUM_THREADS", str(min(8, os.cpu_count() or 4)))
        env.setdefault("MKL_NUM_THREADS", env["OMP_NUM_THREADS"])
    def launch(command, cwd):
        child = subprocess.Popen([str(x) for x in command], cwd=cwd, env=env)
        children.append(child)
        return child
    try:
        comfy_command = [PYTHON, COMFY / "main.py", "--listen", "127.0.0.1", "--port", "8188", "--disable-auto-launch", "--disable-all-custom-nodes", "--disable-api-nodes"]
        if device == "cpu": comfy_command.append("--cpu")
        comfy = launch(comfy_command, COMFY)
        wait_http("http://127.0.0.1:8188/system_stats", comfy)
        if configuration.get("ltx"):
            env.update(STUDYFORGE_TOKEN=secrets.token_urlsafe(32), STUDYFORGE_VIDEO_MODEL=str(HOME / "ltx-model"),
                       STUDYFORGE_DATA=str(HOME / "video-data"), STUDYFORGE_PUBLIC_HOST="")
            launch([LTX_PYTHON, REPO / "engine/server.py"], REPO)
            bridge = launch([LTX_PYTHON, REPO / "web/local-engine/bridge.py"], REPO)
            wait_http("http://127.0.0.1:8766/engine/health", bridge)
            env.update(VIDEO_LOCAL_ORIGIN="http://127.0.0.1:8766", VIDEO_LOCAL_KIND="studyfrog-ltx")
        run(NPM, "run", "assets", cwd=STUDIO, env=env)
        studio = launch(["node", STUDIO / "node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3000"], STUDIO)
        if args.pwa_host:
            from pwa_gateway import validate_host
            validate_host(args.pwa_host)
            pairing_code()
            launch([sys.executable, STUDIO / "scripts/pwa_gateway.py", "--host", args.pwa_host, "--token-file", PWA_TOKEN], STUDIO)
            print("PWA gateway: private HTTPS through Tailscale Serve on port 8767.", flush=True)
            print("Show the pairing code with python scripts/local-studio.py pwa-code.", flush=True)
        print("Open http://127.0.0.1:3000 — press Ctrl+C here to stop.", flush=True)
        while studio.poll() is None:
            if any(child.poll() is not None for child in children if child is not studio):
                raise RuntimeError("A local engine stopped. See terminal output.")
            time.sleep(1)
        if studio.returncode:
            raise RuntimeError("Studio exited with an error.")
    except KeyboardInterrupt:
        pass
    finally:
        for child in reversed(children):
            if child.poll() is None: child.terminate()
        for child in reversed(children):
            try: child.wait(timeout=10)
            except subprocess.TimeoutExpired: child.kill(); child.wait()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    setup = commands.add_parser("setup", help="Install runtime and verified model weights")
    setup.add_argument("--device", choices=["auto", "cpu", "cuda", "mps"], default="auto")
    setup.add_argument("--accept-model-licenses", action="store_true")
    setup.add_argument("--with-ltx", action="store_true", help="Also install large CUDA-only generative-video model")
    start_parser = commands.add_parser("start", help="Launch installed local engines and Studio")
    start_parser.add_argument("--pwa-host", help="Exact private Tailscale hostname; enable the authenticated PWA gateway")
    commands.add_parser("pwa-code", help="Show the private pairing code on this computer")
    args = parser.parse_args()
    try:
        if args.command == "pwa-code":
            print(pairing_code())
        else:
            (install if args.command == "setup" else start)(args)
    except (OSError, RuntimeError, subprocess.CalledProcessError, ValueError) as error:
        print(f"Setup/launch failed: {error}", file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    main()
