# JOIE hosted QA (founder brief 16 Dec 2026)

Owner of the overall matrix and final deliverables: thread "QA and hand over the demo portal".
Each thread writes ONLY its own files here (the folder is shared; last write wins):

| Thread                                                           | Matrix                  | Defects                 | Test ID prefix |
| ---------------------------------------------------------------- | ----------------------- | ----------------------- | -------------- |
| QA and hand over the demo portal (sections 1,3-8,11,14,17,18,21) | matrix-portal.csv       | defects-portal.md       | P-             |
| Design (section 2)                                               | matrix-design.csv       | defects-design.md       | D-             |
| Monetization (sections 9,10)                                     | matrix-monetization.csv | defects-monetization.md | M-             |
| Fixes (sections 12,13,15,16,22)                                  | matrix-fixes.csv        | defects-fixes.md        | F-             |

Defect IDs: <prefix>BUG-NNN. Anyone may fix any defect: add a line "taken by <thread>" under it first.

## Matrix columns

test_id,user_type,screen,route,feature,interaction,expected,actual,en,ar,mobile,tablet,desktop,backend,persistence,permissions,design_fidelity,severity,fix,retest,evidence,result

Result values: Passed | Failed | Fixed and retested | Blocked by an external requirement | Intentionally disabled | Not applicable | Not tested.
Per-cell values for en/ar/mobile/tablet/desktop/backend/persistence/permissions: pass | fail | n/a | not tested.
Never write pass for something not actually exercised on hosted staging (local-only runs say "local" in evidence).

## Defect entry format

### <ID> <short title>

- Severity: Critical | High | Medium | Low
- Where: app, route, user type, device/language
- Steps / expected / actual
- Status: Open | Taken by <thread> | Fixed in PR #n | Retested on hosted (date)

## Hosted staging rules

- Do NOT run Tools > Reset demo data, it belongs to the portal thread.
- Each thread uses its own sandbox, bypass secrets and portal operator; revoke/remove them afterwards.
- Screenshots: /mnt/project-files/qa/screenshots/<area>/<app>-<screen>-<device>-<lang>.png
