# Repository assets and Pages

Use immutable GitHub Release assets for new binary payloads over 5 MB, including
`.bin`, `.wasm`, `.tflite`, `.onnx`, `.gguf`, `.mp4` and `.webp`. Commit only the
versioned URL, license, byte count and SHA-256 digest. Do not add model weights
or private media to the repository. Git attributes cannot select by file size.
GitHub Pages cannot serve Git LFS objects directly, so automatic LFS tracking
would break branch publication of existing media.

Existing tracked binaries remain in place. No Git history was rewritten. Before
moving any existing runtime asset, verify redistribution permission, publish the
versioned asset, verify its size and hash on download, and test CORS, range
requests, MIME types, offline behavior and recovery on Android and iOS. If
browser requests cannot use a release URL, fetch and verify it at build time
and stage the original relative path in the full Pages artifact. Switch Pages
to Actions publishing only after a preview matches the branch site. Keep the
previous release available for rollback. Remove the Git copy only after the
new path works. A later deletion will not shrink existing clones or history.

The [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
include a 1 GB published-site limit, a recommended 1 GB source repository
limit and a soft bandwidth limit of 100 GB/month. Release hosting avoids
duplicating new blobs throughout history, but still costs storage, transfer
time, CI minutes and potentially metered bandwidth. Check the account plan
before migration. Do not assume unlimited free distribution.

After staging source and generated files, regenerate the tree and checksum
inventory from the repository root on Linux. The checksum inventory covers
all tracked files except itself. External assets need their own pinned hashes.

```sh
python3 scripts/generate_project_tree.py
git ls-files -z | grep -zv '^SHA256SUMS$' | LC_ALL=C sort -z | xargs -0 sha256sum > SHA256SUMS
sha256sum -c SHA256SUMS
```
