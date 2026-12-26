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
| JNI | `Java_com_scenio_mth_MainActivity_nativeStatus`, `Java_com_scenio_mth_inference_NativeEngine_`, `Java_com_scenio_mth_inference_NativeEngine_available`, `Java_com_scenio_mth_inference_NativeEngine_cancel`, `Java_com_scenio_mth_inference_NativeEngine_cancelRequest`, `Java_com_scenio_mth_inference_NativeEngine_generate`, `Java_com_scenio_mth_inference_NativeEngine_progress` | Preserve native linkage |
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
