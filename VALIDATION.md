# Validation evidence — 0.11.1

See the [feature matrix](docs/FEATURE_STATUS.md) and [gap register](docs/REMAINING_GAPS.md).
A workflow definition is not a passing result.

## Historical CI only

- [Android and engine](https://github.com/Tajoor621/StudyFrog/actions/runs/42997141882) passed Android lint, JVM tests, release APK/AAB assembly, split verification and engine/browser checks for the Media Learning revision. [Windows](https://github.com/Tajoor621/StudyFrog/actions/runs/42997142120) passed on that revision.
- The [journal emulator run](https://github.com/Tajoor621/StudyFrog/actions/runs/42012904164) passed journal and remix cases but failed Science Explorer window focus. The follow-up readiness change did not resolve it.
- [0.11.0 record](https://github.com/Tajoor621/StudyFrog/blob/3bf60562c9119e0d52463cfdd9d957213185d26e/VALIDATION.md). None of these runs validate the current audit revision.

## Audit CI at `2279e9b8050160b3881ad15d4aa462f6945ecf30`

- [Integrity](https://github.com/Tajoor621/StudyFrog/actions/runs/51915806640), [Studio](https://github.com/Tajoor621/StudyFrog/actions/runs/51915806628), [Windows companion](https://github.com/Tajoor621/StudyFrog/actions/runs/51915806638) and [engine and browser integration](https://github.com/Tajoor621/StudyFrog/actions/runs/51915806646/job/160511325843) passed. The [iOS run](https://github.com/Tajoor621/StudyFrog/actions/runs/51915806632) was cancelled.
- At [51fe8d6](https://github.com/Tajoor621/StudyFrog/actions/runs/51913702349/job/160504614980) Android lint, unit tests and assembly succeeded. Gradle rejected the coverage task during configuration, skipping the emulator. The follow-up reads the JaCoCo file directly and separates emulator scheduling.

## Android SDK and emulator at `3ef18dc5a5da8fe2f3f105126915a0ee6ddfa6a5`

- The [SDK job](https://github.com/Tajoor621/StudyFrog/actions/runs/51917598893/job/160517047118) passed lintDebug, testDebugUnitTest, debug APK and test APK assembly, release APK and bundle assembly, coverage and packaging checks with Firebase disabled. The earlier run at `2279e9b` built successfully but lacked execution data. This revision enables debug unit-test coverage explicitly.
- The [Android 15 emulator](https://github.com/Tajoor621/StudyFrog/actions/runs/51917598893/job/160517046852) passed connectedDebugAndroidTest. Gradle reported 42 finished with DeviceStressTest and RealModelDeviceTest skipped. Physical devices and real-model benchmarking remain pending validation.
- These results apply to the hash above. Later evidence and register edits have their own commits.

## Audit work run locally

- Node 24, Studio at `ce8919e`. The [Studio workflow](.github/workflows/studio-next.yml) runs the same test modules as `npm test`. The historical 22 tests plus two new authorization tests passed locally. The webpack production build succeeded. Without a configured authorizer, production startup exited 1. Some tests use simulated model and Supabase responses.
- The repository audit ran from a Git worktree and an extracted archive without Git metadata. Static checks do not establish runtime safety or inference quality.
- The enhancer rebuild identified six stale bundles. A second build after removal matched the inventory.

- At `2279e9b` the repository check, 18 tooling tests, 7 web Python tests, Node science, worker and storage tests, engine suite (52 collected, one optional smoke test skipped), checksums, audit and generated tree check passed. An earlier concurrent run hit OCR timeouts and a checksum regeneration race. Isolated reruns passed. The local Android SDK was unavailable and the Gradle distribution download failed.
- The root and enhancer HTML from live Pages matched the checked-in entry points. This checks existing publication only. Deployment of the review branch and future external asset delivery remain unverified.

## Coverage

Kotlin at `3ef18dc`, **60 of 2,470 debug production lines (2.43%)** exercised by JVM tests. The SDK job ran `./gradlew --no-daemon debugJvmCoverage -PfirebaseEnabled=false` and read the LINE counter from `app/build/reports/jacoco/debug-jvm.xml`. Connected tests are excluded. Most production lines remain uncovered by JVM tests.

Engine at `51fe8d6`, coverage.py 7.18.0, **1,219 of 1,449 executable statements (84.13%)** across 11 tracked production Python modules. One optional smoke test skipped. Run from `engine/` with dependencies installed.

```sh
python3 -m coverage run --source=. --omit='test_*.py,*/test_*.py' -m unittest discover -s . -p 'test_*.py'
python3 -m coverage report --precision=2 $(git ls-files '*.py' | grep -vE '(^|/)test_|/tests/')
```

## Pending validation

The iOS simulator still requires a passing revision-specific result. Local Gradle and emulator runs remain unverified. Physical devices, accessibility, owner signing, Firebase opt-in, actual model quality, production Community service and independent science and family reviews remain pending validation. See [device validation](docs/DEVICE_VALIDATION.md) and [independent review](docs/INDEPENDENT_REVIEW.md).
