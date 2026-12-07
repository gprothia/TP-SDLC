## Spec
- Spec: `specs/XXX-000-....md`
- Closes #

## Acceptance criteria covered
- [ ] Every [api] criterion has a pytest marked `@pytest.mark.ac("...")`
- [ ] Every [ui] criterion has a Playwright test tagged `@<AC-ID>`
- Deferred: none

## Standards (DEL-3)
- [ ] `standards/checks/all.sh` passes
- [ ] CodeMender: no CRITICAL or HIGH finding in changed code (SEC-13); fixes kept: <!-- IDs, or none -->
- [ ] No new library outside the approved list (CODE-2)
- Rules that decided something in this change: <!-- e.g. AAA-7, SEC-9 -->

## GKE sandbox (before this PR)
<!-- Paste the line printed by scripts/sandbox.sh, e.g.
Sandbox result: PASSED - 20/20 tests passed (namespace dev-feat-ord-002-cancel-order, images dev-95d6ef7)
The full per-test list is posted as a PR comment and a commit status by `scripts/sandbox.sh publish`. -->

## Notes for reviewers
<!-- Review the spec diff first, then the tests, then the code. -->
