"""Enumerate repository paths, including local source files in a ZIP checkout."""
from fnmatch import fnmatchcase
from pathlib import Path
import shutil
import subprocess


def matches(parts, pattern):
    """Match whole path segments. A double star may span directories."""
    if not pattern:
        return not parts
    if pattern[0] == '**':
        return any(matches(parts[i:], pattern[1:]) for i in range(len(parts) + 1))
    return bool(parts) and fnmatchcase(parts[0], pattern[0]) and matches(parts[1:], pattern[1:])


def walk(directory, rules=()):
    ignore = directory / '.gitignore'
    if ignore.is_file():
        for line in ignore.read_text(encoding='utf8').splitlines():
            line = line.rstrip()
            if not line or line.startswith('#'):
                continue
            negate = line.startswith('!')
            pattern = line[1:] if negate else line
            rules += ((directory, pattern.rstrip('/'), pattern.endswith('/'), negate),)
    for path in directory.iterdir():
        if path.name == '.git' or path.is_symlink():
            continue
        folder = path.is_dir()
        ignored = False
        for base, pattern, only_dirs, negate in rules:
            if only_dirs and not folder:
                continue
            parts = path.relative_to(base).parts if '/' in pattern else (path.name,)
            if matches(parts, pattern.lstrip('/').split('/')):
                ignored = not negate
        if not ignored:
            if folder:
                yield from walk(path, rules)
            elif path.is_file():
                yield path


def names(root: Path, *, tracked=False):
    if (root / '.git').exists() and shutil.which('git'):
        args = ['git', 'ls-files', '-z', '--cached']
        if not tracked:
            args.extend(['--others', '--exclude-standard'])
        paths = subprocess.check_output(args, cwd=root).decode('utf8').split('\0')
        return sorted(set(filter(None, paths)))
    return sorted(p.relative_to(root).as_posix() for p in walk(root))
