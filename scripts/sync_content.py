"""Publish shared catalog and exchange fixture bytes from content/."""
import argparse
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
COPIES = {
    'study-catalog.json': ('app/src/main/assets', 'ios/StudyForge/Resources'),
    'portable-project-v1.json': ('app/src/androidTest/assets', 'ios/StudyForgeTests/Resources'),
}


def sync(check):
    stale = []
    for filename, folders in COPIES.items():
        source = ROOT / 'content' / filename
        data = source.read_bytes()
        for folder in folders:
            target = ROOT / folder / filename
            if target.is_file() and target.read_bytes() == data:
                continue
            if check:
                stale.append(str(target.relative_to(ROOT)))
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, target)
    if stale:
        raise SystemExit('Run python3 scripts/sync_content.py to refresh ' + ', '.join(stale))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    sync(parser.parse_args().check)
