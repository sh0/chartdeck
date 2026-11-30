import type { HomeAssistant, StyleName } from '../types';

/** Why a style is suggested: it suits the unit, it draws the history, or what the style is for. */
export type SuggestReason = 'unit' | 'history' | 'purpose';

export interface Suggestion {
  style: StyleName;
  reason: SuggestReason;
}

/** What the editor knows about an entity without asking the server. */
export interface EntityTraits {
  domain: string;
  numeric: boolean;
  unit?: string;
  deviceClass?: string;
  /** Kept in long-term statistics (it has a `state_class`), or a state the recorder logs as is. */
  hasHistory: boolean;
}

const MAX = 4;

/** The traits of an entity from its state, or nothing when it isn't there. */
export function entityTraits(hass: HomeAssistant | undefined, entityId: string | undefined): EntityTraits | undefined {
  const stateObj = entityId ? hass?.states[entityId] : undefined;
  if (!stateObj) return undefined;
  const attributes = stateObj.attributes ?? {};
  const state = String(stateObj.state ?? '').trim();
  const numeric = state !== '' && Number.isFinite(Number(state));
  const unit = typeof attributes.unit_of_measurement === 'string' ? attributes.unit_of_measurement : undefined;
  const deviceClass = typeof attributes.device_class === 'string' ? attributes.device_class : undefined;
  // A number only has history worth a chart once it's kept as statistics; states (on, off,
  // heating) are logged by the recorder as they change.
  const hasHistory = numeric ? typeof attributes.state_class === 'string' : true;
  return { domain: stateObj.entity_id.split('.')[0], numeric, unit, deviceClass, hasHistory };
}

/**
 * Three or four styles that suit an entity, best first: a gauge or bar for its current value,
 * then charts of its history when it has one. Chosen from the unit, the device class and whether
 * it keeps history; nothing for an entity the editor can't see.
 */
export function suggestStyles(traits: EntityTraits | undefined): Suggestion[] {
  if (!traits) return [];
  const list: Suggestion[] = [];
  const add = (style: StyleName, reason: SuggestReason, needsHistory = false) => {
    if (needsHistory && !traits.hasHistory) return;
    if (!list.some((s) => s.style === style)) list.push({ style, reason });
  };
  const { domain, numeric, unit, deviceClass } = traits;

  if (domain === 'climate') {
    add('climate', 'purpose');
    add('state_duration', 'purpose', true);
    add('timeline', 'purpose', true);
  } else if (!numeric) {
    // On/off and other states: when, and for how long.
    add('timeline', 'purpose', true);
    add('state_duration', 'purpose', true);
    add('day_clock', 'purpose', true);
  } else if (deviceClass === 'battery') {
    add('battery', 'purpose');
    add('bar', unit ? 'unit' : 'purpose');
    add('ring', 'purpose');
    add('line', 'history', true);
  } else if (deviceClass === 'temperature' || deviceClass === 'humidity') {
    add('arc', unit ? 'unit' : 'purpose');
    add('line', 'history', true);
    add('histogram', 'purpose', true);
    add('trend', 'purpose', true);
  } else if (deviceClass === 'power') {
    add('needle', unit ? 'unit' : 'purpose');
    add('line', 'history', true);
    add('heatmap', 'purpose', true);
    add('trend', 'purpose', true);
  } else if (deviceClass === 'energy' || deviceClass === 'water' || deviceClass === 'gas') {
    add('column', 'purpose', true);
    add('line', 'history', true);
    add('heatmap', 'purpose', true);
  } else if (deviceClass === 'wind_speed' || deviceClass === 'wind_direction') {
    add('wind_rose', 'purpose', true);
    add('needle', unit ? 'unit' : 'purpose');
    add('line', 'history', true);
  } else if (unit === '%') {
    add('bar', 'unit');
    add('ring', 'purpose');
    add('line', 'history', true);
    add('trend', 'purpose', true);
  } else {
    add('arc', 'purpose');
    add('line', 'history', true);
    add('trend', 'purpose', true);
  }
  // A short list still gets three: a bar and a ring show any number's current value.
  if (numeric) {
    add('bar', 'purpose');
    add('ring', 'purpose');
  }
  return list.slice(0, MAX);
}
