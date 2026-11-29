import type { HassEntity, HomeAssistant, NameConfig, NameItem, NamePartType } from './types';

/*
 * What an entity is called on the card. `name` is text, shown as written, or the parts Home
 * Assistant's own cards build a name from:
 *
 *   name:
 *     - type: entity
 *     - type: area
 *
 * Each part is read from the registries (the entity's own name without its device's, the device,
 * its area, the area's floor) or is a piece of text, and the ones that have something are joined
 * with a space. With no `name` at all an entity goes by its friendly name, as before.
 */

/** The parts read from the registries; `text` is the one that isn't. */
export const NAME_PART_TYPES: NamePartType[] = ['entity', 'device', 'area', 'floor', 'parent_device'];

const SEPARATOR = ' ';

function isItem(raw: unknown): raw is NameItem {
  if (!raw || typeof raw !== 'object') return false;
  const item = raw as { type?: unknown; text?: unknown };
  if (item.type === 'text') return typeof item.text === 'string';
  return NAME_PART_TYPES.includes(item.type as NamePartType);
}

/**
 * Check a `name` option and tidy it: text stays text, one part or a list of parts stays as
 * written, and nothing (or an empty list) is no name. Anything else throws a readable Error.
 */
export function normalizeName(raw: unknown): NameConfig | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'string') return raw;
  // YAML reads `name: 42` as a number: it is still the name somebody typed.
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  const items = Array.isArray(raw) ? raw : [raw];
  if (!items.every(isItem)) {
    throw new Error(
      `"name" must be text, or parts such as "type: entity": ${NAME_PART_TYPES.join(', ')}, or text with its "text"`,
    );
  }
  if (items.length === 0) return undefined;
  return raw as NameItem | NameItem[];
}

/** A name written as parts rather than as text, so it follows the registries. */
export function isComposedName(name: NameConfig | undefined): name is NameItem | NameItem[] {
  return typeof name === 'object' && name !== null;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function friendlyName(stateObj: HassEntity | undefined): string | undefined {
  return text(stateObj?.attributes?.friendly_name);
}

/**
 * What each part is for one entity, from the registries. An entity whose name is its device's
 * (a device's main entity) has no `entity` part of its own; one the registry doesn't know goes by
 * its friendly name.
 */
export function nameParts(
  entityId: string,
  stateObj: HassEntity | undefined,
  hass: HomeAssistant,
): Partial<Record<NamePartType, string>> {
  const entry = hass.entities?.[entityId];
  if (!entry) {
    const friendly = friendlyName(stateObj);
    return friendly ? { entity: friendly } : {};
  }
  const device = entry.device_id ? hass.devices?.[entry.device_id] : undefined;
  const deviceName = text(device?.name_by_user) ?? text(device?.name);
  const parent = device?.via_device_id ? hass.devices?.[device.via_device_id] : undefined;
  const areaId = entry.area_id ?? device?.area_id ?? undefined;
  const area = areaId ? hass.areas?.[areaId] : undefined;
  const floor = area?.floor_id ? hass.floors?.[area.floor_id] : undefined;

  let entity = text(entry.name);
  if (device) {
    // An older integration names its entity "Fridge Power": that is the device, then the entity.
    if (entity && deviceName && entity.toLowerCase().startsWith(`${deviceName.toLowerCase()} `)) {
      entity = text(entity.slice(deviceName.length));
    } else if (entity === deviceName) {
      entity = undefined;
    }
  } else if (!entity) {
    entity = friendlyName(stateObj);
  }

  const parts: Partial<Record<NamePartType, string>> = {};
  const set = (type: NamePartType, value: string | undefined) => {
    if (value) parts[type] = value;
  };
  set('entity', entity);
  set('device', deviceName);
  set('parent_device', text(parent?.name_by_user) ?? text(parent?.name));
  set('area', text(area?.name));
  set('floor', text(floor?.name));
  return parts;
}

/** The parts joined, the card's own way: for a frontend without `formatEntityName`, or no state. */
export function composeName(
  items: NameItem[],
  entityId: string,
  stateObj: HassEntity | undefined,
  hass: HomeAssistant,
): string {
  const parts = nameParts(entityId, stateObj, hass);
  // An entity named after its device: asking for the entity's name means the device's.
  const useDevice = !parts.entity && !items.some((item) => item.type === 'device');
  return items
    .map((item) => {
      if (item.type === 'text') return item.text;
      return parts[useDevice && item.type === 'entity' ? 'device' : item.type];
    })
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .join(SEPARATOR);
}

/**
 * The name to show for an entity. Text is shown as written. Parts are put together by Home
 * Assistant itself where its frontend can (so they read exactly as on its own cards), else by the
 * card. Parts that come to nothing (an area asked for, none set) leave the friendly name, so a row
 * is never left without a name.
 */
export function entityName(
  name: NameConfig | undefined,
  entityId: string,
  stateObj: HassEntity | undefined,
  hass: HomeAssistant,
): string {
  if (typeof name === 'string') return name;
  const fallback = (stateObj?.attributes?.friendly_name as string | undefined) ?? entityId;
  if (!isComposedName(name)) return fallback;
  const items = Array.isArray(name) ? name : [name];
  if (items.length === 0) return fallback;
  let composed: string | undefined;
  if (stateObj && typeof hass.formatEntityName === 'function') {
    try {
      composed = text(hass.formatEntityName(stateObj, items));
    } catch {
      // A frontend that reads names differently: the card's own reading below.
      composed = undefined;
    }
  }
  return composed ?? text(composeName(items, entityId, stateObj, hass)) ?? fallback;
}
