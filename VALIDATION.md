# Validation evidence — 0.11.1

See the [feature matrix](docs/FEATURE_STATUS.md) and [gap register](docs/REMAINING_GAPS.md).
A workflow definition is not a passing result.

## Historical CI only

- [Android and engine](https://github.com/Tajoor621/StudyFrog/actions/runs/42997141882) passed Android lint, JVM tests, release APK/AAB assembly, split verification and engine/browser checks for the Media Learning revision. [Windows](https://github.com/Tajoor621/StudyFrog/actions/runs/42997142120) passed on that revision.
- The [journal emulator run](https://github.com/Tajoor621/StudyFrog/actions/runs/42012904164) passed journal and remix cases but failed Science Explorer window focus. The follow-up readiness change did not resolve it.
- [0.11.0 record](https://github.com/Tajoor621/StudyFrog/blob/3bf60562c9119e0d52463cfdd9d957213185d26e/VALIDATION.md). None of these runs validate the current audit revision.

## Audit work run locally

- Node 24, Studio at `ce8919e`. The [Studio workflow](.github/workflows/studio-next.yml) runs the same test modules as `npm test`. The historical 22 tests plus two new authorization tests passed locally. The webpack production build succeeded. Without a configured authorizer, production startup exited 1. Some tests use simulated model and Supabase responses.
- The repository audit ran from a Git worktree and an extracted archive without Git metadata. Static checks do not establish runtime safety or inference quality.
- The enhancer rebuild identified six stale bundles. A second build after removal matched the inventory.

## Pending validation

The current Android SDK build, JVM coverage, Android emulator and iOS simulator require separate revision-specific results. Physical devices, accessibility, owner signing, Firebase opt-in, actual model quality, production Community service and independent science and family reviews remain pending validation. See [device validation](docs/DEVICE_VALIDATION.md) and [independent review](docs/INDEPENDENT_REVIEW.md).
