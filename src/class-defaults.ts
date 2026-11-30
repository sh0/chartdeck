import { BAND_PRESETS } from './bands';
import type { Band, CardConfig, EntityConfig, HomeAssistant, ResolvedBand } from './types';

/** The device classes with a band preset of their own in `bands.ts`. */
export type DefaultClass = 'temperature' | 'battery';

/** Card-level min, max and bands that suit a kind of sensor. */
export interface ClassDefaults {
  deviceClass: DefaultClass;
  min: number;
  max: number;
  severity: Band[];
}

const copy = (bands: ResolvedBand[]): Band[] => bands.map((band) => ({ ...band }));

/** °C to °F, to a whole degree; the open-ended first band keeps its place below everything. */
const toFahrenheit = (c: number): number => Math.round((c * 9) / 5 + 32);

/**
 * Limits and bands for one device class in the unit the card shows, or nothing when the unit
 * isn't one the preset is written for: 10–30 °C (50–86 °F) with the Temperature bands, and
 * 0–100 % with the Battery (low is bad) bands.
 */
function defaultsFor(deviceClass: string, unit: string | undefined): ClassDefaults | undefined {
  if (deviceClass === 'temperature') {
    const bands = BAND_PRESETS.temperature!;
    if (unit === '°C') return { deviceClass, min: 10, max: 30, severity: copy(bands) };
    if (unit === '°F') {
      const severity = bands.map((band) => ({ ...band, from: toFahrenheit(band.from) }));
      return { deviceClass, min: toFahrenheit(10), max: toFahrenheit(30), severity };
    }
    return undefined;
  }
  if (deviceClass === 'battery' && unit === '%') {
    return { deviceClass, min: 0, max: 100, severity: copy(BAND_PRESETS.battery!) };
  }
  return undefined;
}

/**
 * The defaults for a card's entities, when every one is a sensor of the same supported device
 * class shown in the same unit. An attribute or a formula isn't described by the sensor's device
 * class, and a mix of kinds has no one range that suits them all, so either gives nothing.
 */
export function classDefaults(
  hass: HomeAssistant | undefined,
  entities: CardConfig['entities'],
  cardUnit?: string,
): ClassDefaults | undefined {
  if (!hass || !entities?.length) return undefined;
  let found: { deviceClass: string; unit: string | undefined } | undefined;
  for (const item of entities) {
    const entity: EntityConfig = typeof item === 'string' ? { entity: item } : item;
    if (!entity?.entity || entity.attribute || entity.formula) return undefined;
    const attributes = hass.states[entity.entity]?.attributes;
    const deviceClass = attributes?.device_class;
    if (typeof deviceClass !== 'string') return undefined;
    const own = attributes?.unit_of_measurement;
    const unit = entity.unit ?? cardUnit ?? (typeof own === 'string' ? own : undefined);
    if (found && (found.deviceClass !== deviceClass || found.unit !== unit)) return undefined;
    found = { deviceClass, unit };
  }
  return found ? defaultsFor(found.deviceClass, found.unit) : undefined;
}

const unset = (value: unknown): boolean => value === undefined || value === null || value === '';

/** A card that leaves min, max and bands to the card: the only kind the defaults fill in. */
export function limitsUnset(config: CardConfig): boolean {
  return unset(config.min) && unset(config.max) && config.severity === undefined;
}

/** The config with the defaults for its entities filled in, if all three are unset and any suit. */
export function withClassDefaults(config: CardConfig, hass: HomeAssistant | undefined): CardConfig {
  if (!limitsUnset(config)) return config;
  const defaults = classDefaults(hass, config.entities, config.unit as string | undefined);
  if (!defaults) return config;
  return { ...config, min: defaults.min, max: defaults.max, severity: defaults.severity };
}
