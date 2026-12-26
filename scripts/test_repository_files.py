from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from repository_files import names


class Enumeration(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = root = Path(tmp.name)
        (root / '.gitignore').write_text('**/build/\n*.tmp\n!keep.tmp\n/cache/\n')
        for path in ['src/build/b', 'src/cache/c', 'cache/c', 'src/drop.tmp', 'keep.tmp', 'src/a']:
            file = root / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.touch()
        (root / 'src/.gitignore').write_text('/a\n')
        self.expected = ['.gitignore', 'keep.tmp', 'src/.gitignore', 'src/cache/c']

    def test_zip(self):
        self.assertEqual(names(self.root), self.expected)

    @unittest.skipUnless(shutil.which('git'), 'git unavailable')
    def test_git(self):
        subprocess.run(['git', 'init', '-q'], cwd=self.root, check=True)
        self.assertEqual(names(self.root), self.expected)
        subprocess.run(['git', 'add', '-f', 'src/a'], cwd=self.root, check=True)
        self.assertEqual(names(self.root, tracked=True), ['src/a'])
