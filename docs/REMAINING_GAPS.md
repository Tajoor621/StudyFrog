# Study Frog gap register — 0.11.1

[Feature matrix](FEATURE_STATUS.md) · [Evidence record](../VALIDATION.md) · [Review procedure](INDEPENDENT_REVIEW.md)

Owners are roles, not assigned individuals. Release gates below remain pending validation.

## Branding migration safety

- Public name: **Study Frog**; GitHub slug and Gradle root: `StudyFrog`.
- Android manifest and iOS display name: **Study Frog**.
- Preserve Android `com.scenio.mth`, iOS bundle ID, Swift target/scheme, `ios/StudyForge` source folder, existing class names, JNI symbols, signing aliases and CI artifact paths until a dedicated atomic migration is implemented and validated. Their presence is not itself an app-name conflict.
- Before renaming internal paths, inventory all references and perform the migration in one reviewable change with Android lint/JVM/emulator, iOS simulator, packaging and restore/migration tests.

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
