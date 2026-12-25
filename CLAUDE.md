# star-road: agent orientation

An original single-player collection RPG with active-time party battles, for the browser, phone first, by **evilgouki** (never the owner's real name, email or home path; use `%USERPROFILE%`). Working title. Knowledge base: `C:/Claude Code Projects/arcade-kb` (siblings: `tabletop-kb`, the upstream for shared lessons, and `3d-game-generation`). Read its `rules.md` first, `recipe.md` for the build order, and `gotchas.md` for the area you touch.

## Where things are
- `PLAN.md`: owner decisions D#, open questions with the default in use, milestones. `STATUS.md`: what exists and what is next (rewrite, never append).
- `docs/GAME-DESIGN.md`: the design and the game's own terms (Zenith, Conjunction, Omen, Ascendant, Eclipsed, Constellation, Reliquary, Stardust).
- `docs/spec/10-rules.md`: **the spec is the product.** Rule ids (ARCH-2, ZEN-4, CNJ-4 ...); every number is a key in `src/data/tuning.json`; rulings are logged in its section 24. Where spec and design disagree, the spec wins.
- `docs/presentation-concept.md`: the look (rule 21), pending the owner's reaction.
- `src/engine/` the pure sim (from M1), `src/data/` JSON data, `tools/` validators and sims, `tests/` Vitest suites.

## Sim contract (spec section 0)
- `createBattle(setup)`, `advance(state, commands)` (one fixed tick; pure; never throws; illegal commands are dropped with a `commandRejected` event), `legalCommands(state, party)`, `query.*` (every number the interface shows).
- State is plain JSON. RNG is sfc32 and lives in the state. Every roll and state change emits an event; effects and sounds are driven by events only. The state keeps the command log.
- The sim never hard-codes a rules number and has no DOM, canvas, `Math.random` or `Date.now`. The client never does rules maths.
- Enemies and AI parties decide inside `advance`, so a whole battle runs headless.

## Rules for changes
- Tests are named by rule id (`it('ZEN-4 hold: ...')`). Add a test with the id when you add or change a rule; add a `RULING:` line to spec section 24 when you pick a reading. Never block on an ambiguity.
- `npm run validate:data` fails if the spec cites a tuning key the data lacks, or the data holds a key no rule cites.
- Balance changes need a sim result (rule 38); battles keep real danger (rule 40).
- Standing rules applied without re-asking: every rule in arcade-kb `rules.md` except 30 to 33. In particular save and Continue from the first playable (22), `base.css` and listeners (24), input zones not sprite pixels (25), preload before Start enables (26), keyboard and gamepad maps (27), fill the window (28), never an 8-bit interface (29), a visible effect per sim event (34), several takes per repeating sound (35), a screenshot of the first playable (41), no native tooltips (8).
- **Own the genre, not the franchise** (rules 3, 18, 37): no names, characters, icons, screens or art from the inspiration named in `docs/GAME-DESIGN.md` section 1. Check prompts and copy against it before each art batch.
- Questions go through the multiple-choice UI, at most two batches of four, recommended option first; write the default into `PLAN.md` and keep building (12, 20).
- Image prompts describe subjects in measurements and materials only; the banned word list is arcade-kb rule 23 and is not copied into this repo; never write "pixel art" in a prompt.
- Studios: ask before a GPU run unless `PLAN.md` records a pre-approval, one GPU job at a time, never kill node by image name, stop the studios when done (10, 17).
- Windows: forward slashes in paths; write scripts to files and run them by path.

## Privacy and commits
Before every commit, grep the staged diff for the real name and the home path; it must print nothing. Imperative one-line subject (`M1: ...`, `Sim: ...`, `Docs: ...`), then the attribution lines the session provides. Commit only your own paths. Local repo on `main`, no remote yet (PLAN Q3).

## Gates
`npm run typecheck`, `npm test`, `npm run validate:data`, `npm run build` (all four: `npm run gate`). From M1 add `npm run sim`; from M2 `npm run e2e` at 390 x 844.

Update `arcade-kb/projects/star-road.md` at the end of every milestone (rule 19).
