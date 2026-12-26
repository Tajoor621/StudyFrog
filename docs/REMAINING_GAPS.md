# Study Frog gap register — 0.11.1

[Feature matrix](FEATURE_STATUS.md) · [Evidence record](../VALIDATION.md) · [Review procedure](INDEPENDENT_REVIEW.md)

Owners are roles, not assigned individuals. Release gates below remain pending validation.

## Branding migration safety

- Public name: **Study Frog**; GitHub slug and Gradle root: `StudyFrog`.
- Android manifest and iOS display name: **Study Frog**.
- Preserve Android `com.scenio.mth`, iOS bundle ID, Swift target/scheme, `ios/StudyForge` source folder, existing class names, JNI symbols, signing aliases and CI artifact paths until a dedicated atomic migration is implemented and validated. Their presence is not itself an app-name conflict.
- Before renaming internal paths, inventory all references and perform the migration in one reviewable change with Android lint/JVM/emulator, iOS simulator, packaging and restore/migration tests.

### Compatibility inventory

No identifier migration is part of 0.11.1. Public copy and compatibility keys have separate lifecycles.

| Surface | Identifiers | Migration status |
| --- | --- | --- |
| Native identity | `com.scenio.mth` (Android ID, namespace and iOS bundle) | Frozen for installs and updates |
| Swift source, tests and build | `ios/StudyForge/`, `ios/StudyForgeTests/`, `StudyForgeApp.swift`, `StudyForgeApp`, `StudyForge` module, target and scheme, `StudyForgeTests`, `StudyForge.xcodeproj`, `StudyForge.app` | Retain together with XcodeGen, simulator and export paths |
| Android components | `StudyForgeApplication`, `StudyForgeTheme.kt`, `StudyForgeTheme` | Retain manifest and call sites |
| JNI | `Java_com_scenio_mth_MainActivity_nativeStatus`, `Java_com_scenio_mth_inference_NativeEngine_available`, `Java_com_scenio_mth_inference_NativeEngine_cancel`, `Java_com_scenio_mth_inference_NativeEngine_cancelRequest`, `Java_com_scenio_mth_inference_NativeEngine_generate`, `Java_com_scenio_mth_inference_NativeEngine_progress` | Preserve native linkage |
| Environment and CI | `STUDYFORGE_BENCHMARK_SIZE`, `STUDYFORGE_BIND`, `STUDYFORGE_CHROME`, `STUDYFORGE_CONTROLNET_CANNY`, `STUDYFORGE_CONTROLNET_DEPTH`, `STUDYFORGE_CONTROLNET_POSE`, `STUDYFORGE_DATA`, `STUDYFORGE_DEPTH_ESTIMATOR`, `STUDYFORGE_FALCON_MODEL_DIR`, `STUDYFORGE_IP_ADAPTER`, `STUDYFORGE_KEYSTORE`, `STUDYFORGE_KEY_ALIAS`, `STUDYFORGE_KEY_PASSWORD`, `STUDYFORGE_MEDIA_LEARNING`, `STUDYFORGE_MODEL`, `STUDYFORGE_MODEL_SHA256`, `STUDYFORGE_OCR_LANGUAGE`, `STUDYFORGE_PERSON_DETECTOR`, `STUDYFORGE_PLAYWRIGHT`, `STUDYFORGE_POSE_ESTIMATOR`, `STUDYFORGE_PUBLIC_HOST`, `STUDYFORGE_RUN_DEVICE_STRESS`, `STUDYFORGE_RUN_REAL_MODEL`, `STUDYFORGE_RUN_SEGMENT_SMOKE`, `STUDYFORGE_SEGMENT_MODEL`, `STUDYFORGE_SEGMENT_SHA256`, `STUDYFORGE_STORE_PASSWORD`, `STUDYFORGE_STUDY_MODEL`, `STUDYFORGE_TOKEN`, `STUDYFORGE_VIDEO_MODEL`, `STUDYFORGE_VIDEO_PROFILE`, `STUDYFORGE_VISION_MODEL`, `STUDYFORGE_WHISPER_MODEL_DIR` | Keep existing configuration and secrets references |
| Data, events, filenames, aliases, artifacts and test prefixes | `StudyForge.app`, `StudyForge.sfgx`, `StudyForge.sfgx.json`, `StudyForge.xcodeproj`, `X-StudyForge-Image`, `X-StudyForge-Video`, `studyforge-30s.mp4`, `studyforge-benchmark.json`, `studyforge-device`, `studyforge-image`, `studyforge-ios-simulator`, `studyforge-layered-raster`, `studyforge-local-generation`, `studyforge-ocr-`, `studyforge-onboarding-v1`, `studyforge-original.png`, `studyforge-packaging-test`, `studyforge-project.zip`, `studyforge-prompt-changed`, `studyforge-release.jks`, `studyforge-signed-release`, `studyforge-stitch-`, `studyforge-study-reminder-v1`, `studyforge-study-v1`, `studyforge.apks`, `studyforge.png`, `studyforge.svg`, `studyforgeRelease`, `studyforge_bridge`, `studyforge_feature_progress.db`, `studyforge_feature_settings`, `x-studyforge-image`, `x-studyforge-video` | Retain storage and exchange contracts, script and workflow dependencies |
| Display, exports and signing | `StudyForge`, `studyforge` | Legacy titles, reminder copy, export defaults and signing alias unchanged |
| Caches and web keys | `study-frog-web-`, `study-frog-enhance-`, `studyfrog.projects.v1`, `studyfrog.appearance.v1`, `studyfrog.science.v1` | Separate cache scopes. Never migrate durable storage by cache eviction |

## Feature gaps — acceptance gates

| Area | Owner | Required work | Acceptance evidence |
| --- | --- | --- | --- |
| Real inference | Inference | Evaluate imported SD GGUF and LTX weights, local guidance adapters, prompt adherence and 8K tiled seams on target hardware | Reproducible fixtures, model versions, latency/RAM/thermal measurements, qualitative review |
| Device resilience | Mobile QA | Exercise interrupted imports, low disk space, process death, rotation, backgrounding, 16 KB page devices and real video encoders | Physical Android and iOS test logs and recovery assertions |
| Editing parity | Editor | Add missing iOS vector, typography, SVG/boolean/guide tools; cross-platform editable project interchange | Round-trip tests and iOS/Android edit fidelity fixtures |
| Science quality | Independent science reviewer | Independently review anatomy/mitosis diagrams, citations, labels and medical claims; do not claim diagnostic accuracy | Reviewer sign-off and reference-linked correction log |
| Imaging | Imaging | Develop and validate OCR, reliable factual labels, CT/MRI overlay and semantic zoom only with suitable datasets and review | Dataset, test cases and domain review; no unsupported clinical claims |
| Family controls | Safeguarding reviewer | Threat-model bypasses, verify Keychain/PIN persistence, accessibility and child-oriented content on devices | Independent review and documented limitations |
| Production distribution | Release owner | Validate owner-controlled signing identity and device installation/update on both platforms | Owner-signed Android APK/AAB and iOS distribution evidence; no secrets committed |
| Accessibility | Accessibility QA | Real TalkBack/VoiceOver, font scaling, contrast, keyboard and reduced-motion checks | Device-based checklist and issues resolved |
| Firebase | Release owner | Validate optional enabled build and consent | Owner-configured CI report with no secrets |
| Hosted Studio | Platform | Supply authorization and shared concurrency controls | Hosted security review and multi-instance tests |
| Web media | Web QA | Check device camera, peer connectivity and public model availability | Android/iOS round trips and documented endpoint results |

## Verification rules

1. No feature is marked complete merely because CI compiles or a placeholder exists.
2. Use the exact revision/build evidence in [the validation record](../VALIDATION.md). Earlier green runs cannot certify changed application or build inputs.
3. Preserve data formats and identifiers; add explicit migration tests before altering persistent names or project schemas.
4. Do not claim physical-device validation, production signing, model quality or 10/10 completeness without corresponding evidence.

## Audit actions for 0.11.1

Done means the scoped change is present. The release gates above remain independent.
The [evidence record](../VALIDATION.md) identifies which revision and platform actually ran.

| ID | Status | Owner | Change | Acceptance evidence |
| --- | --- | --- | --- | --- |
| A1 | Done | Web | `8e271dc` Reject excess writes and preserve existing IDs | Storage tests for the twelfth and thirteenth saves, duplicate, import, quota, generic errors and collisions |
| A2 | Done | Android | `7e9a6d3` Android data removal disclosure and regression | FamilyPolicyTest covers deletion after five failures. See D6 for run status |
| A3 | Done | Studio | `064d484`, `ce8919e` Shared authorization, rolling rate window and startup rejection | Studio route and authorization tests, production startup exits 1 |
| A4 | Done | Tooling | `0cacee5` Archive fallback and Git inventory | Both enumeration tests plus actual archive audit |
| A5 | Done | Engine | `9de2b99`, `c960a4b` Private session file and launch guides | SessionTokenTest and bridge environment tests |
| B1 | Done | Tooling | `0644411` Generated tree | generate_project_tree.py --check and inventory CI |
| B2 | Done | Documentation | `bda694c` Central matrix, evidence record and register | Audit links checked. Independent review still pending |
| B3 | Done | Content | `33fac5b` Generate four native copies | sync_content.py --check, catalog and portable fixture tests |
| B4 | Done | Web | `024e2f2` Build inventory and six orphan removals | Repeated locked build and output diff |
| B5 | Done | Mobile | `714b2db` Compatibility inventory above | Tracked path and source inventory, static JNI audit |
| B6 | Done | Web | `e803d39` Document and exercise independent activation cleanup | service-worker.test.cjs |
| C1 | Done | Release | `14b4c36` [Release asset policy](REPOSITORY.md), history retained | Existing Pages assets stay in place. Checksum inventory refreshed |
| C2 | Done | CI | `c621ffd` 50 MB per-blob gate | check_size.py and boundary test |
| C3 | Done | CI | `2833e38` Cache exclusions and tracked-file check | Inventory CI and git check-ignore |
| D1 | Done | Web | `75e61a0` Project handler tests | Chromium project-limit.cjs through browser.cjs |
| D2 | Done | Engine | `90b297a` Startup regression | POSIX mode 0600 and stdout checks. Windows ACL verification pending |
| D3 | Done | Studio | `44546ee` All test modules, Next build, startup guard | Studio CI |
| D4 | Done | Documentation | `74c69b9` Relative link job | check_doc_links.py and documentation CI |
| D5 | Done | QA | `9171a04` Split local and CI evidence from manual work | [Validation record](../VALIDATION.md) |
| D6 | Done | Android QA | Revision-specific Android build and emulator | `2279e9b` focus polling fix. `3af48f5` records SDK and emulator jobs at `3ef18dc` with two device skips |
| E1 | Done | Android | `a8564df` Separate projects, layers, generation, engine and video | SDK build, JVM suite and Android 15 connected tests at `3ef18dc`. See D6 for exclusions |
| E2 | Done | Web | `be41f02` Split browser modules and update bridge and offline allowlists | Web unit and Chromium integration suites |
| E3 | Done | QA | `51fe8d6` JVM coverage and local Python measurement | `f1aecdd`, `3ef18dc` JaCoCo report. [Measured results](../VALIDATION.md#coverage) in `6981f55` and `3af48f5` |
