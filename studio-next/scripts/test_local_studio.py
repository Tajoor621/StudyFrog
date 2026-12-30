"""No-network installer contract tests; model installation remains local and opt-in."""
import hashlib
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("local_studio", Path(__file__).with_name("local-studio.py"))
studio = importlib.util.module_from_spec(spec)
spec.loader.exec_module(studio)

class Response(io.BytesIO):
    def geturl(self):
        return "https://example.invalid/model"

class SetupTests(unittest.TestCase):
    def test_download_checks_sha_before_atomic_replace(self):
        data = b"example weight"
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root)
            spec = ("models/test.safetensors", "https://example.invalid/model", hashlib.sha256(data).hexdigest())
            with patch.object(studio.urllib.request, "urlopen", return_value=Response(data)):
                studio.download(folder, spec)
            self.assertEqual((folder / spec[0]).read_bytes(), data)
            with patch.object(studio.urllib.request, "urlopen", side_effect=AssertionError("already verified")):
                studio.download(folder, spec)
            bad = (spec[0], spec[1], "0" * 64)
            with patch.object(studio.urllib.request, "urlopen", return_value=Response(b"corrupt")):
                with self.assertRaisesRegex(RuntimeError, "checksum"):
                    studio.download(folder, bad)
            self.assertEqual((folder / spec[0]).read_bytes(), data)
            self.assertFalse((folder / (spec[0] + ".part")).exists())

    def test_pairing_code_is_random_persistent_and_untracked(self):
        with tempfile.TemporaryDirectory() as root:
            home = Path(root)
            with patch.object(studio, "HOME", home), patch.object(studio, "PWA_TOKEN", home/"pwa-pairing-code.txt"):
                code = studio.pairing_code()
                self.assertRegex(code, r"^[A-Za-z0-9_-]{43}$")
                self.assertEqual(studio.pairing_code(), code)
                self.assertEqual((home/"pwa-pairing-code.txt").read_text(), code)
                if studio.os.name != "nt":
                    self.assertEqual((home/"pwa-pairing-code.txt").stat().st_mode & 0o777, 0o600)

    def test_explicit_devices_do_not_probe_hardware(self):
        for value in ("cpu", "cuda", "mps"):
            self.assertEqual(studio.select_device(value), value)

if __name__ == "__main__":
    unittest.main()
