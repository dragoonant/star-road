# 10 - Battle Rules Spec (Star-Road, slice v1)

**The spec is the product** (arcade-kb `rules.md` rule 2): the sim implements exactly this, tests are named by these ids, and every ambiguity found while building is logged in section 24 as `RULING: <id> | <what we did> | <why>` with a status word instead of blocking. Where this spec and [GAME-DESIGN.md](../GAME-DESIGN.md) disagree, this spec wins. Every number in `code` whose first segment is a top-level key of `src/data/tuning.json` is a tuning key (default shown in brackets); the sim reads numbers only from data. Every default is a first guess *(tune)* until a `sim` result backs it (rule 38). `npm run validate:data` fails when a key cited here is missing from the data, or a data key is cited nowhere here.

**Scope (rule 6):** the battle slice only, milestones M1 to M3: one controlled party, AI parties, enemies and one raid boss. Collection, draws, levelling, the weapon grid and the hub are designed in GAME-DESIGN sections 6 to 8 and get their own spec (`20-collection.md`) when M4 starts.

Durations are written in seconds and converted once to ticks: `ticks = round(sec * 1000 / time.tickMs)`.

---

## 0. Sim contract (ARCH)
- **ARCH-1** `createBattle(setup) -> State`. `setup = { encounterId, parties: PartySetup[] (1 to raid.maxParties; party 0 is the controlled one), seed: number, tuning?: Partial<Tuning> }`. `PartySetup = { members: UnitId[] (1 to 6, no duplicates across the whole setup), main: ConstellationId | null, subs: ConstellationId[], behavior?: Behavior }`.
- **ARCH-2** `advance(state, commands) -> { state, events }` applies the commands in order at the current tick, then advances **exactly one tick** of `time.tickMs` [50] ms. Pure: never mutates its input and never throws. An illegal command is dropped and reported as a `commandRejected` event with a readable reason.
- **ARCH-3** Commands are plain JSON: `useSkill`, `fireZenith`, `releaseZenith`, `setHold`, `setAutoAttack`, `invoke`, `setTarget`, `setBehavior`, `cancelQueue`. `legalCommands(state, party)` lists what is legal now; an empty command list is always legal.
- **ARCH-4** `query.*` computes every number the interface shows (damage previews with breakdown, time to next action, landing chance of a debuff, cooldown seconds, cast time left, cancel progress, mode gauge). The client never does rules maths (rule 8).
- **ARCH-5** State is **plain JSON**: no classes, Maps, Sets, functions or `undefined`. `JSON.parse(JSON.stringify(s))` round-trips to a deep-equal state.
- **ARCH-6** Randomness comes only from an sfc32 RNG whose state lives in the battle state. No `Math.random` or `Date.now` in the sim. Same seed plus same command log gives the same battle.
- **ARCH-7** Every roll emits an event with its full breakdown (inputs, modifiers, final chance, roll, outcome). Every state change that matters emits an event; effects and sounds are driven by events only (rule 34).
- **ARCH-8** The state keeps the accepted command log as `[tick, party, command]` entries, for replay and bug reports.
- **ARCH-9** Enemy and AI-party decisions are made inside `advance` from the state alone (AIB, ENM), so a headless run needs no client. A page hook `advance(sec)` on `window.__starroad` steps the sim and draws one frame for tests.

## 1. Time and tick order (TIME)
- **TIME-1** One tick resolves in this order: (1) commands; (2) timed effects tick down, expire, and pulse (STS-4); (3) cooldowns and locks tick down; (4) action gauges fill (ATB-2); (5) enemy casts progress and resolve (OMN); (6) ready enemies act; (7) AI parties decide (AIB); (8) ready party members act, party order then slot order (ACT); (9) Conjunction windows close (CNJ-4); (10) knock-outs and swaps (KO); (11) end checks (END).
- **TIME-2** The sim has no slow motion. **Focus** is a client feature: while a skill tray or target picker is open the client runs the sim at `time.focusSlowFactor` [0.25] of real time. A value of 1 turns it off; 0 would be a pause and is not offered in the slice.
- **TIME-3** A battle has a time limit: `limit.questSec` [300] for quests, `limit.raidSec` [600] for raids. Reaching it is a defeat (END-3).

## 2. Units (UNIT)
- **UNIT-1** A unit has: `element`, `hp` / `maxHp`, `atk`, `def`, `spd`, an action gauge, a list of skills with cooldowns, timed effects, and (party members only) a Zenith bar and a Zenith.
- **UNIT-2** A party has up to `party.frontline` [4] members in the front and up to `party.backline` [2] in the back. Only front members act, are targeted and gain bar.
- **UNIT-4** A setup may carry per-pilgrim growth from outside the battle: HP and attack multipliers and the number of unlocked skills. The battle applies them once, when it is created; nothing else about a pilgrim changes.
- **UNIT-3** Elements: Ember, Tide, Stone, Gale, Dawn, Dusk (ELM).

## 3. Action gauge (ATB)
- **ATB-1** Each acting unit's gauge runs from 0 to `atb.gaugeMax` [1000]. At battle start each gauge is rolled uniformly between `atb.startGaugeMin` [0] and `atb.startGaugeMax` [300] so actions are staggered.
- **ATB-2** Per second a gauge fills by `atb.baseFillPerSec` [250] x (`spd` / `atb.spdReference` [100]) x (1 + haste - slow), where haste and slow are the capped sums of BUF-5. A stunned, staggered, casting or Eclipsed unit does not fill.
- **ATB-3** A unit whose gauge is full is **ready**. Acting empties the gauge to 0 (overflow is not kept).

## 4. Party actions (ACT)
- **ACT-1** A ready party member does exactly one of these, checked in order: (a) its Zenith, if the bar is full and it is not holding (ZEN-3); (b) its queued strike skill (SKL-3); (c) nothing, if it is holding with a full bar (ZEN-4); (d) a basic attack, if auto-attack is on (default on); (e) nothing.
- **ACT-2** A basic attack hits the party's target once, for `attack.mult` [1.0] x attack damage (DMG). It becomes a triple attack with chance `attack.tripleRate` [0.05], otherwise a double attack with chance `attack.doubleRate` [0.2]; each rate plus its buffs is capped at `attack.multiRateCap` [0.75]. Each hit rolls damage separately.
- **ACT-3** A member with auto-attack off and nothing queued stays ready until told to act.

## 5. Skills (SKL)
- **SKL-1** A skill is data: `kind` (`strike` or `instant`), `cooldownSec`, `target` (enemy, all enemies, self, ally, party), and a list of effects from this vocabulary: `damage { mult, hits, element?, cap? }`, `status { id, magnitude, durationSec, accuracy? }`, `heal { pctMaxHp | flat }`, `shield`, `barGain`, `gaugeGain`, `dispel` (remove one enemy buff), `cleanse` (remove one ally debuff), `stall` (remove Omen pips), `revive`.
- **SKL-2** An **instant** skill resolves the moment it is commanded, costs no action gauge, and may be used whenever its owner is in the front, alive, not stunned, and its cooldown is 0. After any instant its owner cannot use another for `skill.instantLockSec` [0.3].
- **SKL-3** A **strike** skill spends the owner's action: commanded while ready it resolves at once in place of the basic attack; commanded while not ready it is queued and resolves when the owner is next ready. A member holds at most `skill.queueSize` [1] queued strike; a new one replaces it.
- **SKL-4** A cooldown starts when the skill resolves, not when it is queued. Cooldowns tick in battle time.
- **SKL-6** A pilgrim uses its first `skill.baseSlots` [3] skills unless its setup unlocks more (UNIT-4); a locked skill cannot be commanded.
- **SKL-5** Strike hits build the Zenith bar like attack hits (ZEN-2); instant skills do not unless they carry `barGain`.

## 6. Zenith (ZEN)
- **ZEN-1** Each party member has a Zenith bar from 0 to `zenith.barMax` [100] and one Zenith: a named finishing move with its own multiplier (default `zenith.defaultMult` [4.0]) and optional effects.
- **ZEN-2** Bar gain: `zenith.gainPerHit` [8] per attack or strike hit landed; `zenith.gainOnDamaged` [4] each time the member takes damage; `zenith.gainOnAllyZenith` [10] to every other front member when a member fires its Zenith. The bar does not exceed the maximum.
- **ZEN-3** A member with a full bar that is ready and not holding fires its Zenith as its action. The bar empties to 0.
- **ZEN-4** **Hold.** Each member has a hold flag (`setHold`). A holding member with a full bar that becomes ready takes no action and stays ready. Before the bar is full, holding changes nothing.
- **ZEN-5** `fireZenith(member)` makes one held, ready, full-bar member fire now. `releaseZenith(party)` makes every such member of the party fire on this tick, in slot order, and clears their hold flags for this one firing.
- **ZEN-6** A Zenith cannot miss and is not affected by Blind.

## 7. Conjunction (CNJ)
- **CNJ-1** When a member fires a Zenith and its party has no open window, a Conjunction window opens for `conj.windowSec` [3.0] with that Zenith as link 1.
- **CNJ-2** Every further Zenith fired by a different member of the same party while the window is open adds a link, up to `conj.maxLinks` [4]. Adding a link does not extend the window.
- **CNJ-3** A window with one link closes with no effect.
- **CNJ-4** When the window closes, or as soon as it reaches the maximum links, a window with 2 or more links deals a **Conjunction burst** to the target of the first link: damage equal to the sum of the linked Zeniths' final damage times `conj.burstShare.links2` [0.25], `conj.burstShare.links3` [0.35] or `conj.burstShare.links4` [0.5]. The burst's element is the element of most links (ties: the first link's), it rolls no critical and no variance, and it is capped by DMG-6.
- **CNJ-5** Windows are per party. Parties in a raid do not link with each other (R-3).

## 8. Damage (DMG)
- **DMG-1** `raw = atk x mult x atkMod x elementMod x critMod x variance`, then `final = raw / max(def x defMod, dmg.minDef [1])`, then the cap of DMG-6, then target modifiers (shield, Eclipsed MOD-5), rounded down, never below `dmg.min` [1].
- **DMG-2** `atkMod` is the product over brackets of (1 + bracket sum) for attack-up effects, times (1 - capped attack-down) (BUF).
- **DMG-3** `defMod = 1 + capped defence-up - capped defence-down`.
- **DMG-4** `variance` is uniform between `dmg.varianceMin` [0.95] and `dmg.varianceMax` [1.05].
- **DMG-5** A hit is critical with chance `crit.baseRate` [0.05] plus the attacker's critical effects; `critMod` is then `crit.mult` [1.5], otherwise 1.
- **DMG-6** Soft caps by source: `cap.attack` [300000], `cap.skill` [600000], `cap.zenith` [1500000], `cap.conjunction` [2000000]. Damage above the cap counts at `cap.excessRate` [0.2]. A skill may carry its own cap.
- **DMG-7** Enemy attacks on party members use the same formula with the enemy's `atk` and the member's `def`, without soft caps.
- **DMG-8** Healing cannot exceed `maxHp`. A shield absorbs damage before `hp`.

## 9. Elements (ELM)
- **ELM-1** Ember beats Gale, Gale beats Stone, Stone beats Tide, Tide beats Ember. Dawn and Dusk each beat the other.
- **ELM-2** `elementMod` is `element.strongMult` [1.5] when the attacker's element beats the target's, `element.weakMult` [0.75] when the target's beats the attacker's, otherwise 1. Dawn against Dusk and Dusk against Dawn are both strong.
- **ELM-3** A damage effect uses its own element if it names one, otherwise its owner's.

## 10. Timed effects (BUF)
- **BUF-1** A timed effect has an id, a magnitude, a remaining duration, a source, and a **bracket** (`normal`, `elemental`, `unique`).
- **BUF-2** The same effect id from any source does not stack: the stronger magnitude stays and the duration is refreshed to the longer of the two.
- **BUF-3** Different ids in the same bracket add together; brackets multiply (DMG-2).
- **BUF-4** Caps on summed magnitude per bracket: attack-up `buff.cap.atkUp` [1.0], defence-up `buff.cap.defUp` [1.0].
- **BUF-5** Caps across all sources: haste `buff.cap.haste` [0.5], slow `debuff.cap.slow` [0.5], attack-down `debuff.cap.atkDown` [0.5], defence-down `debuff.cap.defDown` [0.5].
- **BUF-6** A debuff lands with chance `accuracy x (1 - resistance)`, never below `debuff.minLandChance` [0.05]; a skill with no accuracy always lands. The roll is an event (ARCH-7).
- **BUF-7** Each time a given debuff id lands on an enemy, that enemy's resistance to that id rises by `debuff.resistGrowthPerLand` [0.1] for the rest of the battle.
- **BUF-8** `dispel` removes the enemy buff with the least time left; `cleanse` removes the ally debuff with the least time left. Effects marked `permanent` cannot be removed.

## 11. Statuses (STS)
- **STS-1** Slice status ids: `atkUp`, `defUp`, `atkDown`, `defDown`, `haste`, `slow`, `critUp`, `doubleUp`, `tripleUp`, `burn`, `poison`, `blind`, `regen`, `shield`, `taunt`, `stun`.
- **STS-2** Blind: the unit's basic attacks and strike hits miss with chance `status.blind.missChance` [0.3]. A miss deals no damage and gives no bar.
- **STS-3** Taunt multiplies the member's hostility weight by `status.taunt.hostilityMult` [4] (TGT-3).
- **STS-4** Burn, poison and regen pulse every `status.dotIntervalSec` [1.0]. On an enemy, burn deals `status.burn.pctMaxHpPerPulse` [0.005] of max HP capped at `status.burn.capPerPulse` [5000]; poison deals `status.poison.pctMaxHpPerPulse` [0.008] capped at `status.poison.capPerPulse` [8000]. On a party member the same percentages apply without the cap. Pulses ignore attack, defence and element.
- **STS-5** A stunned unit does not fill its gauge, cannot use skills and cannot fire a Zenith. Bosses are immune to `stun` unless their data says otherwise.

## 12. Targeting (TGT)
- **TGT-1** Each party has one target enemy (`setTarget`). Single-target actions hit it. When it dies the target becomes the living enemy with the lowest index.
- **TGT-2** An enemy single-target action first picks a party, then a front member of it.
- **TGT-3** Member weight: `hostility.memberBase` [1], times taunt (STS-3). Party weight: `hostility.partyBase` [1] + `hostility.partyDamageShareWeight` [2] x that party's share of all damage dealt to this enemy so far. Picks are weighted random rolls (events).
- **TGT-4** An enemy area action names its scope: one party (picked by TGT-3) or every party.

## 13. Enemies (ENM)
- **ENM-1** An enemy acts when ready: a basic attack or a listed skill chosen by its data script (an ordered list of `when` conditions; first match wins), then it gains Omen pips (OMN-1).
- **ENM-2** Enemy data: element, `maxHp`, `atk`, `def`, `spd`, pip count, mode gauge size (0 = no modes), debuff resistances, script, specials, triggers.
- **ENM-5** A setup may scale every enemy of the battle, summoned ones included: HP and mode gauge by one factor, attack by another. Cancel thresholds are not scaled.
- **ENM-4** A trigger may **summon** enemies. They join the same battle at the next free index with an empty action gauge, no pips and no damage history; they count for victory (END-1), for area actions and for targeting like any other enemy.
- **ENM-3** **Triggers** fire once when HP first falls to or below a threshold: a forced special (cast starts at once, pips unchanged), a phase change (new script, element, stats multipliers), a cleanse of all its debuffs, or a mode change. Several thresholds crossed by one hit fire in order from highest to lowest.

## 14. Omens (OMN)
- **OMN-1** After each enemy action the enemy gains `omen.pipsPerAction` [1] pip (`mode.ascendant.pipsPerAction` [2] while Ascendant), up to its pip count.
- **OMN-2** A ready enemy with full pips starts **casting** its next special instead of acting: the special's name, target scope and cancel condition are shown, and the cast lasts the special's own time or `omen.castSec` [3.0].
- **OMN-3** A special may declare a **cancel condition**, counted from the start of the cast across all parties: land N hits, deal N damage, land N debuffs, or fire N Zeniths.
- **OMN-4** If the condition is met before the cast ends, the special is cancelled, pips reset to 0 and the enemy is staggered (no gauge fill, no action) for `omen.cancelStaggerSec` [2.0].
- **OMN-5** If the cast ends first, the special resolves, pips reset to 0 and the gauge empties.
- **OMN-6** The `stall` effect removes pips, never below 0, and does nothing during a cast.

## 15. Modes (MOD)
- **MOD-1** An enemy with a mode gauge is in one of three modes: Normal, Ascendant, Eclipsed. It starts Normal with the gauge at 0.
- **MOD-2** In Normal the gauge fills by the damage the enemy takes. Full gauge: the enemy becomes Ascendant.
- **MOD-3** Ascendant: its `atk` is multiplied by `mode.ascendant.atkMult` [1.3], its action gauge fills at `mode.ascendant.fillMult` [1.25], and it gains pips faster (OMN-1).
- **MOD-4** In Ascendant the gauge drains by the damage taken; Zenith and Conjunction damage drain at `mode.zenithDrainMult` [1.5]. Empty gauge: the enemy becomes Eclipsed.
- **MOD-5** Eclipsed lasts `mode.eclipsed.durationSec` [12]: any cast is cancelled without stagger, the action gauge and pips are frozen, and the enemy takes `mode.eclipsed.damageTakenMult` [1.25] damage. Then it returns to Normal with the gauge at 0.
- **MOD-6** Damage over-time pulses do not move the mode gauge.

## 16. Knock-outs and swaps (KO)
- **KO-1** A member at 0 HP is knocked out: it leaves the front, loses its timed effects, and its queued skill is dropped.
- **KO-2** After `ko.swapDelaySec` [1.0] the first living back member takes the empty slot with an empty action gauge and its Zenith bar as it was.
- **KO-3** A party with no living member is **wiped**. Its open Conjunction window closes with what it has.
- **KO-4** `revive` returns a knocked-out member to an empty front slot (or the back if the front is full) at the stated HP.

## 17. Constellations (CST)
- **CST-1** A party brings one main constellation and up to `summon.subSlots` [4] subs.
- **CST-2** The main's **aura** is a permanent effect on the whole party from the first tick.
- **CST-3** `invoke` is instant and affects the whole party or all enemies as the constellation's data says. Each constellation has its own cooldown; all are locked for the first `summon.initialLockSec` [20] of a battle (the main is not), and after any invoke the party cannot invoke for `summon.partyLockSec` [10].

## 18. Raids (RAID)
- **RAID-1** A raid is a battle with 1 to `raid.maxParties` [4] parties against the same enemies. No unit appears in two parties.
- **RAID-2** Party 0 starts as the controlled party; the others are AI parties (AIB). Commands for a party other than the controlled one are rejected, except `setBehavior`.
- **RAID-3** When the controlled party is wiped and another party lives, control passes after `raid.takeoverDelaySec` [1.5] to the living party with the lowest index; its behavior stops applying.
- **RAID-4** The battle tracks, per party: damage dealt, hits, debuffs landed, Zeniths, Conjunctions and cancels earned. These feed the result screen and TGT-3.

## 19. AI party behavior (AIB)
- **AIB-1** A behavior is plain JSON: `zenith` (`asap` | `chain` | `onEclipsed`), `skills` (`onCooldown` | `saveForEclipsed`), `heal` (on or off), `cancel` (on or off), `target` (`followPlayer` | `lowestHp` | `boss`). Default: `chain`, `onCooldown`, heal on, cancel on, `followPlayer`.
- **AIB-2** An AI party decides every `ai.decisionIntervalSec` [0.5], from the state only, with no randomness.
- **AIB-3** `chain`: members hold; the party releases when `ai.holdMinReady` [3] held members are ready (or all living front members, if fewer), or when the oldest hold has lasted `ai.holdMaxSec` [8].
- **AIB-4** `onEclipsed`: members hold until the party's target is Eclipsed, then release; the same maximum hold applies. Against an enemy with no modes it behaves as `chain`.
- **AIB-5** `saveForEclipsed`: while the target is Ascendant, offensive buffs, damaging debuffs and strike skills wait for Eclipsed (in Normal mode nothing waits); healing, cleansing and defensive skills (shields, defence up, taunt, regeneration on a hurt party, and debuffs that weaken or slow the enemy) do not wait.
- **AIB-6** Heal on: a heal is used when a front member is at or below `ai.healBelowPct` [0.5] of max HP.
- **AIB-7** Cancel on: while an enemy is casting a special with a cancel condition, the party spends whatever advances it (held Zeniths for a Zenith condition, debuff skills for a debuff condition), ignoring the waits above.

### Bot results per behavior (raid-vhal, three parties, 40 games each, seed 1, 2026-12-24)
| Zenith order | Skill order | Win % | Avg s | Fallen per game (of 12) |
|---|---|---|---|---|
| chain | onCooldown | 95 | 358 | 4.5 |
| asap | onCooldown | 85 | 329 | 5.8 |
| onEclipsed | onCooldown | 93 | 329 | 4.1 |
| chain | saveForEclipsed | 65 | 436 | 7.7 |
| asap | saveForEclipsed | 53 | 376 | 9.3 |
| onEclipsed | saveForEclipsed | 58 | 416 | 8.4 |

Reading: chaining beats firing at once; saving skills for Eclipsed is still the weaker order, because the Eclipsed bonus (`mode.eclipsed.damageTakenMult`) does not repay the cooldowns left idle. Open balance question for M4. A player who sends no commands loses this raid (0 of 40).

## 20. Battle end (END)
- **END-1** Victory: every enemy is at 0 HP.
- **END-2** Defeat: every party is wiped.
- **END-3** Defeat: the time limit is reached (TIME-3).
- **END-4** After the end no command is accepted and `advance` returns the state unchanged with a `battleOver` event once.

## 21. Battle HUD (HUD)
The battle screen is designed portrait-first at 390 x 844 and fills any window (rules 28, 39). Zones are layout rectangles, never sprite pixels (rule 25).
- **HUD-1** Top to bottom in portrait: enemy strip (name, HP, mode gauge, pips, cast banner with cancel progress), battle scene, party row (one card per front member: HP, action gauge, Zenith bar, hold light, statuses), skill tray of the selected member, command bar (Release, Hold all, Constellations, Target, Pause).
- **HUD-2** In landscape the scene takes the full width under the enemy strip; below it the party row sits on the left and the tray and command bar stack on the right. Every unit in the scene is drawn as its own art standing on the ground with a shadow; a unit is never shown as a letter or a token.
- **HUD-3** Every zone is at least `hud.minZonePx` [56] CSS pixels on each side with `hud.zoneGapPx` [6] between zones; no zone overlaps another or a readout.
- **HUD-4** Tap a member card to select it (opens its tray and starts Focus, TIME-2); tap a skill to command it; tap the card's Zenith bar to toggle hold; tap the scene on an enemy's zone to target it.
- **HUD-5** Keyboard: `1` to `4` select a member, `Q` `W` `E` `R` its skills, `Z` fire its Zenith now, `Space` Release, `H` Hold all, `Tab` next target, `C` Constellations, `F` toggle Focus, `Escape` or `P` pause. Gamepad: bumpers select a member, face buttons its skills, right trigger Release, left trigger Hold all, d-pad target, Start pause. Both maps are shown on the pause screen (rule 27).
- **HUD-6** Raid: a strip of small party plates (HP sum, held-Zenith count, behavior icon) for the AI parties; tapping one opens its behavior sheet.

## 22. Save (SAV)
- **SAV-1** Envelope `{ game: "star-road", version: save.version [1], savedAt, setup, seed, commands, snapshot }`; the snapshot reopens; storage key `starroad-save`.
- **SAV-2** A battle is saved when it starts and at each checkpoint: every enemy trigger (ENM-3) and every enemy death. Continue names the encounter, the boss HP percentage and the time saved.
- **SAV-3** Unreadable, foreign, old-version or missing-content saves are refused with a reason and an offer to discard. A finished battle clears its save.

## 23. Invariants (INV) - checked by `sim` after every tick
- **INV-1** `0 <= hp <= maxHp`, gauges and bars within their ranges, no negative duration or cooldown.
- **INV-2** Battle tick, damage totals and per-party counters never decrease.
- **INV-3** Every event type has an effect entry and a sound entry (rule 34).
- **INV-4** Serialise then parse gives a deep-equal state, and replaying the command log from the seed gives the same state.
- **INV-5** A battle cannot stall: the time limit ends it (END-3).
- **INV-6** No unit is in two parties or two slots.

## 24. Rulings log
`RULING: <rule id> | <what we did> | <why>` and a status word (`open`, `provisional`, `owner-confirmed`). Newest last.
- RULING: R-1 | ARCH-2 | The sim ticks at 20 Hz (50 ms), not the KB recipe's 60 Hz; the client draws at display rate and interpolates gauges | Battle rules have no physics; a coarser tick makes headless balance sims three times cheaper and every duration a whole number of ticks | provisional
- RULING: R-2 | SKL-2, SKL-3 | Skills come in two kinds: instants are free of the action gauge, strikes spend the action | Keeps the source genre's "buff freely, then attack" feel while giving the action gauge a real decision | provisional
- RULING: R-3 | CNJ-5 | Conjunctions do not link across parties | Keeps the timing decision inside the party the player controls; cross-party links can be added once raids are playable and measured | provisional
- RULING: R-4 | ZEN-4 | A holding member with a full bar does not attack while it waits | Holding must cost something (lost attacks, more hits taken) or a full chain is always correct | provisional
- RULING: R-5 | TIME-2 | Focus slow-down lives in the client, not the sim | The sim stays a pure fixed-step function and replays do not depend on how long the player looked at a menu | provisional
- RULING: R-6 | TIME-3 | Every battle has a time limit that ends in defeat | Gives INV-5 a hard stop and real danger (rule 40) against bosses that out-heal a weak party | provisional
- RULING: R-7 | STS-2 | Debuff resistance is keyed by status kind and grows each time that kind lands | One rule covers every debuff; a boss resists what is used on it most | provisional
- RULING: R-8 | STS-4 | Blind on an enemy can make its attacks and script skills miss, never its telegraphed specials | A special is answered by cancelling it (OMN-3), not by a coin flip | provisional
- RULING: R-9 | ZEN-1, MOD-6 | Zenith bar gain on taking damage and mode gauge movement come from hits only, not from damage-over-time pulses | Pulses would fill bars and drain gauges with no decision behind them | provisional
- RULING: R-10 | ENM-3 | A special forced by an HP trigger leaves pips and the action gauge unchanged | The forced special is extra pressure, not a replacement for the next Omen | provisional
- RULING: R-11 | OMN-4, KO-2, RAID-3 | Stagger, swap-in and takeover delays are counted in whole ticks from the tick after the event | Keeps every stated duration exact at 20 Hz | provisional
- RULING: R-12 | AIB-3 | An AI party never spends a strike while one of its Zenith bars is full | The strike would spend the action the Zenith needs (ACT-1) and break its own chain | provisional
- RULING: R-13 | ENM-4 | The raid boss summons two String-Wisps at 60 percent HP; summoned enemies start with an empty gauge and must be defeated for victory | A second target forces a targeting decision mid-raid; the empty gauge gives the player a beat to react | provisional
- RULING: R-15 | AIB-5 | Saving skills for Eclipsed never withholds defensive skills | With everything withheld the bot won 13 percent of raids against 95 percent when using skills freely; an order the player can give must not be a trap | provisional
- RULING: R-16 | RAID-1 | The slice raid is fought by three parties of four from a roster of twelve | The owner asked for "multiple AI parties, not just a second"; four more pilgrims were added to make three full parties | provisional
- RULING: R-17 | ENM-2 | Quest enemy attack was lowered after measuring a player who sends no commands (first quest: wiped in 39 s before, wins in 76 s after) | The bot is far better than a new player; the first quest must teach, not punish | provisional
- RULING: R-14 | ENM-2 | Enemy HP and attack in the slice data were set by the headless bot, not by the design doc's first numbers | At the first numbers the bot won every battle with no knock-outs (no danger) | provisional

## Sources
[GAME-DESIGN.md](../GAME-DESIGN.md); [PLAN.md](../../PLAN.md) decisions D1 to D12 (owner, 2026-12-24); arcade-kb `rules.md`, `recipe.md` steps 2 to 4 and `templates/spec-10-rules.md` (read 2026-12-24).
