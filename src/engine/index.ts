// Public surface of the sim, bound to the game's own data.
import tuningJson from '../data/tuning.json';
import unitsJson from '../data/units.json';
import enemiesJson from '../data/enemies.json';
import constellationsJson from '../data/constellations.json';
import encountersJson from '../data/encounters.json';
import * as B from './battle';
import { decide } from './ai';
import type { AdvanceResult, Behavior, Command, Content, Setup, State } from './types';

export * from './types';
export { query } from './query';
export { front, living, targetOf, tn, secT, isReady, barFull, has, DEFAULT_BEHAVIOR, DEBUFFS } from './battle';

function byId<T extends { id: string }>(list: T[]): Record<string, T> {
  return Object.fromEntries(list.map((d) => [d.id, d]));
}
export const content: Content = {
  units: byId(unitsJson as Content['units'][string][]),
  enemies: byId(enemiesJson as Content['enemies'][string][]),
  constellations: byId(constellationsJson as Content['constellations'][string][]),
  encounters: byId(encountersJson as Content['encounters'][string][]),
};
export const baseTuning: Record<string, number> = B.flattenTuning(tuningJson);

export function createBattle(setup: Setup, c: Content = content): State {
  return B.createBattle(setup, c, baseTuning);
}
export function advance(state: State, commands: Command[] = [], c: Content = content): AdvanceResult {
  return B.advance(state, commands, c);
}
export function legalCommands(state: State, party: number, c: Content = content): Command[] {
  return B.legalCommands(state, c, party);
}
/** The deterministic decision function used by AI parties; the headless bot feeds it to the controlled party. */
export function botCommands(state: State, party: number, behavior: Behavior, c: Content = content): Command[] {
  return decide(state, c, party, behavior).filter((cmd) => !B.checkCommand(state, c, party, cmd));
}
export function serialize(state: State): string {
  return JSON.stringify(state);
}
export function deserialize(text: string): State {
  return JSON.parse(text) as State;
}
