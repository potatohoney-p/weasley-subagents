# Differences from upstream

Weasley Subagents is a modified fork of pi-subagents. This document records where the code came from, how much of it is still upstream code, and what this fork changed.

## Upstream

| Item | Value |
| --- | --- |
| Project | [pi-subagents](https://github.com/nicobailon/pi-subagents) (npm `pi-subagents`) |
| Copyright holder | Nico Bailon: `Copyright (c) 2026 Nico Bailon`, line 3 of the upstream `LICENSE` at the import commit |
| License | MIT. Verbatim copy of the upstream `LICENSE` at the import commit: [`LICENSES/MIT-pi-subagents.txt`](../LICENSES/MIT-pi-subagents.txt) |
| Import commit | [`45e65bd3d143b582a380d0fa8f7e366dc3c58c94`](https://github.com/nicobailon/pi-subagents/commit/45e65bd3d143b582a380d0fa8f7e366dc3c58c94), "Merge pull request #718 from nicobailon/feat/watchdog-scope-policies", committed 2026-08-01T08:07:20Z. Upstream `package.json` version at that commit: 0.38.0, plus unreleased changes. |
| Fork root commit | `78f4c65` (2026-08-01T13:25:12Z), "chore: rebrand repositories and reset git metadata" |

The root commit `78f4c65` contains the upstream tree at the import commit with these changes:

- Renamed the package and brand: `pi-subagents` to `weasley-subagents`, `PI_SUBAGENT_*` to `WEASLEY_SUBAGENT_*`, `.pi-subagents` to `.weasley-subagents`, `skills/pi-subagents/` to `skills/weasley-subagents/`.
- Omitted the upstream `LICENSE` file. It is restored as `LICENSES/MIT-pi-subagents.txt`.
- Removed the README lines that referred to `nicobailon` (the banner image and links to `pi-web-access` and `pi-mcp-adapter`).
- Pointed `REPO_URL` in `install.mjs` at this repository.
- Re-serialized `package.json` and removed its `author`, `license`, `repository`, `homepage`, and `bugs` fields.

The upstream git history (641 commits reachable from `45e65bd3`) was not carried into this repository.

Upstream later released its own 0.39.0 (commit `ad314315`, 2026-08-01T19:22:34Z). That is a different release from this fork's 0.39.0 (2026-08-02). See the provenance note at the top of [`CHANGELOG.md`](../CHANGELOG.md).

### How the import commit was identified

The root commit's files were compared with neighbouring upstream `main` commits after normalizing the brand names. Upstream `38b9d0af` and `45e65bd3` have the same tree, and those two commits had the most identical files: 332 of the 337 files in `78f4c65`. The other 5 files are `CHANGELOG.md`, `README.md`, `install.mjs`, `package.json`, and `package-lock.json`, changed as listed above. No upstream `main` commit exists between `45e65bd3` (08:07:20Z) and the fork root commit (13:25:12Z).

## How the comparison was measured

Script: [`docs/provenance/measure_upstream_overlap.py`](https://github.com/potatohoney-p/weasley-subagents/blob/main/docs/provenance/measure_upstream_overlap.py). It needs only git and the Python standard library. The npm package does not include it; run it from a clone of this repository.

```bash
git clone https://github.com/nicobailon/pi-subagents.git ../pi-subagents
python3 -I docs/provenance/measure_upstream_overlap.py . 3ada626 ../pi-subagents 45e65bd3d143b582a380d0fa8f7e366dc3c58c94
```

On Windows, run the second command with `python` or `py -3` instead of `python3`.

- Both trees are read from git objects.
- Text is normalized on both sides before comparison:
  - the UTF-8 BOM is removed;
  - line endings are converted to LF;
  - trailing whitespace is stripped;
  - the brand token in front of `subagent` (`weasley` or `pi`) is replaced with a neutral token, in both file contents and paths.
- Method A compares normalized SHA-256 digests of files at the same path.
- Method B tokenizes each text file. A token counts as upstream if it is part of a 12-token sequence that also occurs anywhere in the upstream tree. `package-lock.json` and binary files are excluded.
- Uncovered tokens give an upper bound for text written in this fork. They also include the Apache-2.0 license text, governance documents, and the rewritten README.

Run environment: Python 3.14.5, git 2.49.0, Windows 11, 2026-12-21. Measured revision: `3ada626`, the last `main` commit before this document was added.

## Own-authored share

Method B, fork `3ada626` against upstream `45e65bd3`:

| Scope | Tokens | Also in upstream | Not in upstream |
| --- | ---: | ---: | ---: |
| `src/` | 594,193 | 589,342 (99.18%) | 4,851 (0.82%) |
| `test/` | 705,543 | 681,954 (96.66%) | 23,589 (3.34%) |
| Other text files | 70,306 | 64,056 (91.11%) | 6,250 (8.89%) |
| All text files | 1,370,042 | 1,335,352 (97.47%) | 34,690 (2.53%) |

Method A, files at `3ada626`:

- 362 files in total: 289 identical to upstream after normalization, 47 changed, 26 new.
- 2 upstream files are absent: `banner.png` and `.github/assets/subagent-fleet-inspector.png`.

Line counts from git: `git log --no-merges --numstat 78f4c65..3ada626`, excluding `package-lock.json`, gives 23 commits with +3,524 / -2,157 lines.

- The launch commit `72901e3` accounts for +747 / -2,009 lines. Most of the deletions are the README rewrite.
- The other 22 commits add +2,777 / -148 lines. About 82% of the added lines are tests: src +459 / -81, test +2,279 / -66, other files +39 / -1.

## Changes made in this fork

The table below covers non-merge commits in `78f4c65..3ada626`. Line counts come from `git log --numstat` and exclude `package-lock.json`. The only lockfile change is in `72901e3` (+407 / -147).

| Commit | Date | Summary | Main files | Files | +/- |
| --- | --- | --- | --- | ---: | ---: |
| `72901e3` | 2026-08-02 | Launch commit. Rewrote the README. Added an Apache-2.0 LICENSE, NOTICE, governance documents, issue and PR templates, and generated brand images. Rewrote `install.mjs` as a version-pinned installer and remover. Moved the config path, keeping a legacy fallback. Fixed the Windows home directory being treated as a project root. Added an opt-in session share viewer. Changed the CI workflows and added tests. Removed `banner.png` and the Fleet inspector screenshot. | `README.md`, `install.mjs`, `src/extension/config.ts`, `src/agents/agents.ts`, `src/runs/background/share-link.ts`, `test/unit/installer.test.ts`, `test/unit/share-viewer.test.ts` | 33 | +747 / -2,009 |
| `40ff04f` | 2026-10-20 | fix: preserve durable outcomes during async reconciliation | `src/runs/background/stale-run-reconciler.ts`, `src/runs/shared/nested-events.ts`, `src/shared/atomic-json.ts`, 2 test files | 6 | +206 / -15 |
| `179e1f7` | 2026-10-20 | test: isolate mock response queues across resets | `test/support/mock-pi.ts`, `test/unit/mock-pi.test.ts` | 2 | +121 / -6 |
| `fcbcc95` | 2026-10-20 | test: verify runner sharing opt-in and upload guards | `test/integration/session-share.test.ts`, `test/support/share-runner-fixture.mjs` | 2 | +188 / -0 |
| `f556f3f` | 2026-10-21 | fix: escalate foreground cancellation after ignored SIGTERM | `src/runs/foreground/execution.ts`, `test/integration/foreground-cancellation.test.ts` | 3 | +185 / -3 |
| `257014c` | 2026-10-22 | fix: preserve UTF-8 in acceptance verification output | `src/runs/shared/acceptance.ts`, `test/unit/acceptance-output.test.ts` | 3 | +125 / -4 |
| `749a453` | 2026-10-22 | fix: attempt owned-process cleanup for acceptance verification | `src/runs/shared/verification-cleanup.ts` (new), `src/runs/shared/acceptance.ts`, `src/runs/background/subagent-runner.ts`, `src/shared/types.ts`, `test/unit/acceptance-process-cleanup.test.ts` | 7 | +461 / -29 |
| `dba3dc7` | 2026-10-22 | test: isolate verification cleanup teardown and retain timeout evidence | `test/integration/async-execution.test.ts`, `test/unit/acceptance-process-cleanup.test.ts` | 2 | +71 / -18 |
| `cb806ae` | 2026-10-22 | test: cover acceptance output-drain completion and expiry | `test/unit/acceptance-process-cleanup.test.ts` | 1 | +122 / -8 |
| `b809573` | 2026-10-22 | test: flush settlement before checking drain deadline | `test/unit/acceptance-process-cleanup.test.ts` | 1 | +6 / -3 |
| `44e04ba` | 2026-10-22 | test: preserve unit reports through natural worker exit | `package.json`, `test/support/check-runner-reporting.mjs` | 2 | +93 / -1 |
| `8a2de67` | 2026-10-22 | test: isolate the reporter exit boundary from reader buffering | `test/support/check-runner-reporting.mjs` | 1 | +31 / -12 |
| `c76273c` | 2026-10-22 | test: await captured output before simulated cleanup failure | `test/unit/acceptance-process-cleanup.test.ts` | 1 | +20 / -1 |
| `559c2d6` | 2026-10-23 | feat: wait for selected async runs | `src/runs/background/subagent-wait.ts`, `src/extension/schemas.ts`, `src/runs/background/async-status.ts`, `src/runs/background/wait-tool.ts`, `test/unit/scoped-subagent-wait.test.ts`, `test/integration/scoped-subagent-wait.test.ts` | 9 | +505 / -13 |
| `78c2b33` | 2026-10-23 | fix: preserve observed child terminal proofs through projections | `src/runs/background/process-terminal.ts`, `test/unit/child-terminal-proof.test.ts` | 3 | +61 / -1 |
| `250a7ba` | 2026-10-24 | fix: isolate optional JSONL artifact stream failures | `src/shared/jsonl-writer.ts`, `test/unit/jsonl-writer.test.ts` | 2 | +124 / -8 |
| `6d05109` | 2026-10-25 | fix: reject pre-aborted foreground launch admission | `src/runs/foreground/execution.ts`, `test/integration/foreground-admission.test.ts` | 3 | +138 / -0 |
| `82670e5` | 2026-10-25 | fix: preserve own named chain outputs across serialization | `src/runs/shared/chain-outputs.ts`, `src/runs/foreground/chain-execution.ts`, `src/runs/background/subagent-runner.ts`, `src/runs/shared/dynamic-fanout.ts`, 3 test files | 8 | +102 / -4 |
| `9b2a32f` | 2026-10-25 | test: narrow optional helpers in named-output regressions | `test/integration/async-execution.test.ts`, `test/integration/chain-execution.test.ts` | 2 | +6 / -2 |
| `2eccdca` | 2026-10-26 | fix: preserve ambiguous preferred-provider model requests | `src/runs/shared/model-fallback.ts`, `test/unit/model-preferred-ambiguity.test.ts` | 3 | +69 / -4 |
| `2c1dbdf` | 2026-10-29 | fix: narrow terminal proof before retaining runner instances | `src/runs/background/process-terminal.ts` | 1 | +3 / -1 |
| `c9c552b` | 2026-10-29 | test: make mock claims exclusive and synchronize aggregate timeout readiness | `test/integration/async-execution.test.ts`, `test/support/mock-pi-script.mjs`, `test/unit/mock-pi.test.ts` | 3 | +78 / -14 |
| `db164f7` | 2026-10-29 | fix: validate fresh scoped identity before reconciliation effects | `src/runs/background/async-status.ts`, `src/runs/background/stale-run-reconciler.ts`, `test/unit/scoped-subagent-wait.test.ts` | 3 | +62 / -1 |

The main files listed for most rows leave out `CHANGELOG.md` and `README.md`, but the file counts include them.

There are three merge commits:

- `6f78050` (2026-10-29) is an octopus merge of the 12 branches from `40ff04f` to `2eccdca`. It also contains edits that none of its parents has, which were measured by redoing the merge one parent at a time in a scratch clone:
  - integration and e2e test timeouts in `package.json`;
  - fixture timing in `test/unit/acceptance-process-cleanup.test.ts`;
  - `.pi` project-root isolation in three agent tests.

  That comes to 5 files, +12 / -6, not counting the `CHANGELOG.md` conflict resolution.
- `57a5cee` (#19) has the same tree as its second parent `2c1dbdf`.
- `3ada626` (#20) has the same tree as its second parent `db164f7`.

Commits on `main` after `3ada626` are not in the table. List them with `git log 3ada626..`. They contain:

- this attribution work;
- installer fixes in `install.mjs` and `test/unit/installer.test.ts`: `npx weasley-subagents` failed on every Windows install (`pi.cmd` was spawned without a shell) and did nothing on macOS and Linux (the CLI entry-point check never matched), and a Pi installed as `pi.exe` on Windows was not found;
- a quoting fix in `test/integration/async-execution.test.ts`.

## What remains upstream code

Everything not listed above is upstream code with the brand renamed. That includes:

- The extension entry point and the large majority of `src/`: 99.18% of `src/` tokens at `3ada626`. Of the 148 TypeScript files in `src/`, 2 are new (`src/runs/background/share-link.ts` and `src/runs/shared/verification-cleanup.ts`) and 22 differ from upstream. The rest are identical after normalization.
- `agents/`, `prompts/`, and `skills/`. The fork changed 3 skill reference files by a few lines.
- Most of the test suite. 15 test and test-support files are new in this fork; 14 upstream test and test-support files were modified.
- The features and fixes described in `CHANGELOG.md` entries 0.1.0 through 0.38.0, and the upstream block inside 0.39.0.
