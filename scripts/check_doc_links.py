"""Check local Markdown destinations without fetching remote URLs."""
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
LINK = re.compile(r'(?:\]\(|^\s{0,3}\[[^\]]+\]:\s*)(?:<([^>]+)>|([^\s)]+))', re.M)


def broken_links(folder):
    for page in sorted(folder.rglob('*.md')):
        content = re.sub(r'^```.*?^```[^\n]*', '', page.read_text(encoding='utf8'), flags=re.M | re.S)
        for link in LINK.finditer(content):
            target = link[1] or link[2]
            url = urlsplit(target)
            if url.scheme or url.netloc or not url.path:
                continue
            path = (page.parent / unquote(url.path)).resolve()
            if not path.is_relative_to(folder.parent) or not path.exists():
                yield f'{page}: missing relative destination {target}'


if __name__ == '__main__':
    errors = list(broken_links(ROOT / 'docs'))
    if errors:
        raise SystemExit('\n'.join(errors))
    print('All relative documentation files resolve.')
