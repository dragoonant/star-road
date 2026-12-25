# Star-Road STATUS

Rewrite this file at the end of every milestone; do not append.

**As of:** 2026-12-24 | **Milestone:** M1 done | **Next:** M2 (first playable battle screen)

## What works now
| Area | State | Evidence |
|---|---|---|
| Plan | Owner decisions D1 to D12, open questions Q1 to Q7 with defaults | `PLAN.md` |
| Design | World, terms, battle, raids, slice roster of 8, boss, collection, growth, hub | `docs/GAME-DESIGN.md` |
| Battle spec | 24 sections, rule ids ARCH to INV, 14 rulings | `docs/spec/10-rules.md` |
| Tuning data | 80 keys, every one cited by a spec rule; 64 read by the code, all present | `npm run validate:data` |
| Sim | Whole battle: ATB, skills, Zeniths, hold and release, Conjunctions, statuses, Omens and cancels, modes, knock-outs and swaps, constellations, raids with AI parties and takeover | `src/engine/`, 88 rule tests in `tests/engine/` |
| Slice data | 8 pilgrims, 4 enemies and a practice post, 4 constellations, 5 encounters | `src/data/*.json` |
| Headless bot | Plays every encounter, checks invariants, round-trip and replay each game | `npm run sim -- --games 200` |
| Debug page | Text battle page: every command is a button, speed and pause, `window.__starroad.advance(sec)` | `npm run dev` (port 5291) |
| Art | Draft style guide, sample tooling, first samples in two style directions; owner's choice pending | `docs/ART-STYLE.md`, `tools/art/`, `art/samples/board-*.jpg` |
| Presentation concept | "The pilgrim's star-chart", pending the owner's reaction | `docs/presentation-concept.md` |
| Save, real HUD, audio | Not started (specified: SAV, HUD) | |
| Hosting | Local repo only, no remote | PLAN Q3 |

## Balance (bot, 200 games each, seed 1, 2026-12-24)
| Encounter | Parties | Win % | Avg s | Fallen per game | Zeniths | Conjunctions | Cancels |
|---|---|---|---|---|---|---|---|
| quest-jackals | 1 | 100 | 43.5 | 0.00 | 4.9 | 1.4 | 0.7 |
| quest-tortoise | 1 | 100 | 104.2 | 0.10 | 12.8 | 4.2 | 0.1 |
| quest-mixed | 1 | 98 | 129.8 | 0.40 | 16.4 | 5.3 | 1.0 |
| raid-vhal | 2 | 89 | 434.2 | 2.35 | 106.1 | 33.9 | 10.1 |

The first quest has no danger for the bot (rule 40); it is the tutorial fight. Whether a human finds the raid fair is unknown until M2 is playable.

## Gates (run before every commit)
`npm run gate` = `typecheck` | `test` (92 tests) | `validate:data` | `sim -- --games 20` | `build`. All green on 2026-12-24.

## Deferred in the coverage test
HUD-*, SAV-* (M2) and INV-3 (effects table, M2). Remove each from `tests/engine/coverage.test.ts` when it lands.

## Open
| Item | Owner of the decision | Default in use |
|---|---|---|
| Art style direction A or B | owner | none; art production waits |
| Layout, presentation concept, hosting | owner | PLAN Q1 to Q3 |
| Title, captain and callings, menu UI framework | owner | PLAN Q5 to Q7 |

## Known failing
Nothing.
