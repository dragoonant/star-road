# Star-Road STATUS

Rewrite this file at the end of every milestone; do not append.

**As of:** 2026-12-24 | **Milestone:** M0 done | **Next:** M1 (sim)

## What works now
| Area | State | Evidence |
|---|---|---|
| Plan | Owner decisions D1 to D12, open questions Q1 to Q7 with defaults | `PLAN.md` |
| Design | World, terms, battle, raids, slice roster of 8, boss, collection, growth, hub | `docs/GAME-DESIGN.md` |
| Battle spec | 24 sections, rule ids ARCH to INV, 6 rulings | `docs/spec/10-rules.md` |
| Tuning data | 80 keys, every one cited by a spec rule | `src/data/tuning.json`; `npm run validate:data` |
| Presentation concept | "The pilgrim's star-chart", pending the owner's reaction | `docs/presentation-concept.md` |
| Sim | Not started | |
| Client | Placeholder title page only (rule 24 stylesheet and listeners in place) | `src/main.ts`, `src/base.css` |
| Save, HUD, art, audio | Not started (specified: SAV, HUD) | |
| Hosting | Local repo only, no remote | PLAN Q3 |

## Gates (run before every commit)
`npm run gate` = `typecheck` | `test` (4 tests) | `validate:data` | `build`. All green on 2026-12-24.

## Open
| Item | Owner of the decision | Default in use |
|---|---|---|
| Layout, presentation concept, hosting, GPU approval | owner | PLAN Q1 to Q4 |
| Title, captain and callings, menu UI framework | owner | PLAN Q5 to Q7 |

## Known failing
Nothing.

## Next
1. M1: slice data (8 pilgrims, 3 enemies, Vhal, 4 constellations), the sim in `src/engine/` rule by rule with tests named by id, a headless `sim` with a bot and the invariants of spec section 23, and a text debug page.
2. Beside M1: the art style bible and three sample pilgrims for the owner's sign-off (needs the GPU answer, PLAN Q4).
