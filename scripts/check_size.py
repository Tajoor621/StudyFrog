"""Measure committed blobs, including only pointer bytes for LFS objects."""
import subprocess

LIMIT = 50_000_000


def summarize(entries, limit=LIMIT):
    total = 0
    large = []
    for path, size in entries:
        total += size
        if size > limit:
            large.append((path, size))
    return total, large


def blobs():
    for record in subprocess.check_output(['git', 'ls-tree', '-rlz', 'HEAD']).split(b'\0'):
        if not record:
            continue
        meta, path = record.split(b'\t', 1)
        _, kind, _, size = meta.split()
        if kind == b'blob':
            yield path.decode('utf8'), int(size)


if __name__ == '__main__':
    total, violations = summarize(blobs())
    print(f'Total tracked size: {total:,} bytes')
    for name, size in violations:
        print(f'{name}: {size:,} bytes exceeds {LIMIT:,}. Use release assets.')
    raise SystemExit(bool(violations))
