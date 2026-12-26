import io
import os
from pathlib import Path
import secrets
import stat
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

import server


class SessionTokenTest(unittest.TestCase):
    def test_startup_writes_private_token_and_logs_path_only(self):
        output = io.StringIO()
        token = secrets.token_urlsafe(32)
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            path = root / 'session.token'
            path.write_text('previous')
            with patch.object(server, 'ROOT', root), patch.object(server, 'TOKEN', token), \
                    patch.object(server, 'Server'), patch.object(server.threading, 'Thread'), \
                    redirect_stdout(output):
                server.main()
            self.assertIn(str(path), output.getvalue())
            self.assertNotIn(token, output.getvalue())
            self.assertEqual(path.read_text(), token)
            if os.name == 'posix':
                self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
