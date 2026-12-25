# Star-Road PLAN

From arcade-kb `templates/PLAN.md`. Rewrite, do not append. Owner decisions carry the owner's words and a date (rule 14); every open question has a default in use and work continues on it (rule 20).

**Status:** M0 done (scaffold, plan, battle spec, tuning data), 2026-12-24.

## 1. Decisions
| # | Topic | Decision | Who / when | Source |
|---|---|---|---|---|
| D1 | Premise | A single-player game "similar to the way Granblue Fantasy plays": party synergies, element wheel with light and dark, collecting legendary characters | owner, 2026-12-24 | kickoff message |
| D2 | IP line | Own the genre, not the franchise: original title, world, cast, terms, art, interface. An exact copy of the inspiration's art style was declined; an original style bible in the same broad tradition instead | owner accepted the plan, 2026-12-24 | rules 3, 18, 37; GAME-DESIGN 1 |
| D3 | Combat pace | "Active ATB": gauges fill in real time, enemies act while the player chooses, held finishing moves chain | owner, 2026-12-24 (batch 1) | spec ATB, ZEN, CNJ |
| D4 | Collection | "Earned-currency gacha": draw screen with rarities, rate-ups and a guarantee counter, no real money | owner, 2026-12-24 (batch 1) | GAME-DESIGN 6 |
| D5 | Game loop | "Quest board + raid bosses" | owner, 2026-12-24 (batch 1) | GAME-DESIGN 8 |
| D6 | Project home and stack | "New repo, browser game": Vite, TypeScript strict, Canvas 2D battle scene, pure sim, Vitest, Playwright | owner, 2026-12-24 (batch 1) | recipe step 1 |
| D7 | Setting | "Star-road pilgrims": caravans travelling between fallen constellations | owner, 2026-12-24 (batch 2) | GAME-DESIGN 2 |
| D8 | First slice | "Slice plus gacha and hub": battle slice, then draw screen, party builder and a small quest board | owner, 2026-12-24 (batch 2) | milestones M1 to M5 |
| D9 | Raid allies | "Multiple ai parties, not just a second." | owner, 2026-12-24 (batch 2) | spec RAID, AIB |
| D10 | Art pipeline | "AI-generated, style bible first": written style guide, sample characters for approval, then production | owner, 2026-12-24 (batch 2) | rules 7, 13, 23 |
| D11 | Knowledge base | "Use our knowledge bases to kickstart the game." arcade-kb is the fit (2D canvas, fixed-step sim, phone first); its rules apply without re-asking | owner, 2026-12-24 | arcade-kb `rules.md` |
| D12 | Save key | `starroad-save` | default, 2026-12-24 | rule 22; spec SAV-1 |

## 2. Open questions (each with a default in use; none blocks work)
| # | Question | Default in use | Asked | Answer |
|---|---|---|---|---|
| Q1 | Orientation and layout (rules 28, 39) | Portrait-first on phones, landscape fills the window (spec HUD-1, HUD-2) | not yet | |
| Q2 | Presentation concept (rule 21) | "The pilgrim's star-chart" (`docs/presentation-concept.md`) | not yet | |
| Q3 | Hosting (rule 36) | Local repo only for now; a private GitHub repo with Pages plus a private Artifact per playable build from M2 | not yet | |
| Q4 | GPU studio runs (rule 10) | Ask first before each run | not yet | |
| Q5 | Title | "Star-Road" is a working title | not yet | |
| Q6 | A player-avatar captain with switchable callings | Not in the slice; revisit at M4 | not yet | |
| Q7 | UI framework for menu screens (hub, draws, party) | DOM with a small view layer chosen at M4; the battle is Canvas 2D | not yet | |

Both question batches allowed by rule 12 were used on 2026-12-24. Q1 to Q4 are the ones worth an answer before M2.

## 3. Standing rules adopted
Every rule in arcade-kb `rules.md` except 30 to 33 (card games). Adapted: rule 39's driving pad and pedals do not apply; its intent (generous fixed zones, nothing under the thumbs, analogue only where it helps) is carried by spec HUD-1 to HUD-4. The sim ticks at 20 Hz, not 60 (ruling R-1).

## 4. Milestones
| # | Milestone | Done when | Status | Date |
|---|---|---|---|---|
| M0 | Scaffold, `CLAUDE.md`, `PLAN.md`, `STATUS.md`, design doc, battle spec, tuning data | typecheck, test, validate:data and build green | done | 2026-12-24 |
| M1 | Sim: units, gauges, skills, Zenith, Conjunction, damage, statuses, enemies with Omens and modes; slice data; headless `sim` with a bot; text debug page | tests by rule id; `sim` clean on invariants; save round trip | done | 2026-12-24 |
| M2 | First playable battle: canvas scene, HUD at 390 x 844 and desktop, Focus, save and Continue, rules 24 to 29 and 41 | one party against quest enemies, playable with a thumb, with screenshots | done | 2026-12-24 |
| M3 | Raid: multiple AI parties, behavior sheets, takeover, Vhal with three phases | raid playable; bot results per behavior in the spec | done | 2026-12-24 |
| M4 | Roster of 12, Reliquary, constellations, levels and uncaps, party builder; spec `20-collection.md` | builder playable; growth sim | done | 2026-12-24 |
| M5 | Stargazing, Stardust economy, Guiding Star, the Board, the Road and the camp | the owner's first slice is complete | done | 2026-12-24 |
| M6 | Style bible and three sample pilgrims (runs beside M1), then sprites, portraits, audio | owner sign-off on samples; atlas through the gallery check; `sounds.html` judged by ear | art done 2026-12-25; audio waits for owner | |

## 5. Out of scope for now
Multiplayer, real-money purchases, stamina and timers, story writing beyond chapter stubs, the captain and callings (Q6), cross-party Conjunctions (R-3).

## Sources
Owner messages and multiple-choice answers, 2026-12-24; arcade-kb `rules.md`, `recipe.md`, `templates/` (read 2026-12-24).
