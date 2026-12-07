---
description: Build an approved spec - tests, code, CodeMender security review, GKE staging with full regression, evidence, PR (rules: standards/testing.md, coding.md, security.md, delivery.md)
---

# /build-spec

Usage: `/build-spec specs/<ID>-<name>.md`. Rules: `standards/testing.md` (tests), `coding.md` and
`security.md` (code), `delivery.md` (gates and PR). Quote rule IDs in the plan.

## 1. Check and plan
// turbo
1. `python standards/checks/check_spec.py <spec>` passes and the spec is `status: approved`; you are on
   its `feat/...` branch. Otherwise stop: the spec needs `/write-spec` first.
2. Plan: for each acceptance criterion, the tests to add (file + name) and the code changes.
   Name any library you need; if it isn't in the approved list (CODE-2), stop: it needs a PR
   to the standards repository first. Note anything ambiguous. **Wait for the user to approve the plan.**

## 2. Tests first
3. Write the tests (TEST-2 to TEST-7).
// turbo
4. `python standards/checks/check_traceability.py` passes (TEST-1).
5. Run the app and both suites locally. The new tests fail (nothing built yet); all old tests
   pass. Show the user the failing list - it is the definition of done.
   - `cd services/api && ENABLE_TEST_HOOKS=true uvicorn app:app --port 8080` (in-memory data; add
     `DATABASE_URL=postgresql://...` to run against a local PostgreSQL, as the sandboxes do)
   - `cd services/web && API_URL=http://localhost:8080 uvicorn app:app --port 3000`
   - `API_BASE_URL=http://localhost:8080 pytest tests/api -q`
   - `cd tests/ui && WEB_BASE_URL=http://localhost:3000 API_BASE_URL=http://localhost:8080 npx playwright test`

## 3. Build
6. Change `services/` until **every** test passes, new and old, and
   `standards/checks/all.sh` passes (style, approved libraries, code security, Dockerfiles).
   Never edit a test or the spec to get there (TEST-8); if one is wrong, stop and explain.
7. Click through each [ui] criterion in the browser and show the user screenshots.
8. **Security review with CodeMender (SEC-13).** If the `codemender-security` plugin is
   installed, ask it: "Is this safe to commit? Check my changes with CodeMender." It scans the
   changed files and the files that depend on them, and confirms each finding is exploitable.
   - CRITICAL or HIGH: "Have CodeMender fix <finding ID> and validate the fix." Re-run both
     test suites. Show the user each finding, the fix and the passing tests; the user decides
     whether to keep each fix. Never weaken a test to get a fix through (TEST-8).
   - MEDIUM or LOW: list them for the PR description.
   - Plugin not installed: say so, and that CI will run the same scan on the PR.
9. Set the spec to `status: implemented`. Commit everything: `<ID>: implement <feature>`.

## 4. Stage on GKE and run the full regression
// turbo
10. `scripts/sandbox.sh all`: builds the images for this commit, stages the app as pods in
   `dev-<repo>-<branch>`, runs **all** tests in a test pod, prints `Sandbox result: ...`.
11. Red: read `reports/<namespace>/`, fix, commit, repeat step 10. Never open a PR on red.

## 5. Pull request with evidence
12. `git push -u origin HEAD`.
13. Write `.tmp/pr.md` from `.github/pull_request_template.md` (spec, `Closes #<issue>`,
    criteria covered, the CodeMender result from step 8, the sandbox result line). Show it, then
    `gh pr create --base main --title "<ID>: <title>" --body-file .tmp/pr.md`.
// turbo
14. `scripts/sandbox.sh publish`: posts the sandbox result as a commit status and a PR comment
    listing every test and its criterion.
15. **Leave the sandbox running** (demo mode): do NOT run `scripts/sandbox.sh down`.
    Tell the user the namespace name so they can show it on GKE. It is removed by
    `scripts/sandbox.sh down` when they are done, or by the cleanup workflow after 24 hours.
    <!-- Normal mode: restore the line below to delete the sandbox straight away.
    // turbo
    15. `scripts/sandbox.sh down`.
    -->
16. Print the PR URL. CI now repeats the checks independently; a person reviews and merges.
