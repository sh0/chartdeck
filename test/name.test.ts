import { describe, expect, it, vi } from 'vitest';
import { normalizeConfig } from '../src/config';
import { composeName, entityName, isComposedName, nameParts, normalizeName } from '../src/name';
import { resolveEntities } from '../src/resolve';
import type { HomeAssistant, NameItem } from '../src/types';
import { makeHass } from './helpers/hass';

/**
 * A fridge in the kitchen on the ground floor, behind a hub: its power sensor has a name of its
 * own, its main sensor goes by the device's, and an old-style sensor carries the device's name in
 * its own. A helper has no device, and one sensor is not in the registry at all.
 */
function home(): HomeAssistant {
  const hass = makeHass({
    'sensor.fridge_power': ['85', { friendly_name: 'Fridge Power' }],
    'sensor.fridge': ['4', { friendly_name: 'Fridge' }],
    'sensor.fridge_door': ['0', { friendly_name: 'Fridge Door' }],
    'sensor.helper': ['3', { friendly_name: 'Helper' }],
    'sensor.loose': ['1', { friendly_name: 'Loose sensor' }],
    'sensor.renamed': ['2', { friendly_name: 'Cold box Power' }],
  });
  hass.entities = {
    'sensor.fridge_power': { entity_id: 'sensor.fridge_power', name: 'Power', device_id: 'fridge' },
    'sensor.fridge': { entity_id: 'sensor.fridge', name: null, device_id: 'fridge' },
    'sensor.fridge_door': { entity_id: 'sensor.fridge_door', name: 'Fridge Door', device_id: 'fridge' },
    'sensor.helper': { entity_id: 'sensor.helper', name: 'Helper', area_id: 'office' },
    'sensor.renamed': { entity_id: 'sensor.renamed', name: 'Power', device_id: 'renamed', area_id: 'office' },
  };
  hass.devices = {
    fridge: { id: 'fridge', name: 'Fridge', area_id: 'kitchen', via_device_id: 'hub' },
    hub: { id: 'hub', name: 'Zigbee hub' },
    renamed: { id: 'renamed', name: 'FRG-200', name_by_user: 'Cold box', area_id: 'kitchen' },
  };
  hass.areas = {
    kitchen: { area_id: 'kitchen', name: 'Kitchen', floor_id: 'ground' },
    office: { area_id: 'office', name: 'Office' },
  };
  hass.floors = { ground: { floor_id: 'ground', name: 'Ground floor' } };
  return hass;
}

const parts = (...types: string[]) => types.map((type) => ({ type })) as NameItem[];

describe('normalizeName', () => {
  it('keeps text, one part and a list of parts, and reads nothing as no name', () => {
    expect(normalizeName('Fridge')).toBe('Fridge');
    expect(normalizeName(42)).toBe('42');
    expect(normalizeName({ type: 'area' })).toEqual({ type: 'area' });
    const list = [{ type: 'entity' }, { type: 'text', text: 'in' }, { type: 'area' }];
    expect(normalizeName(list)).toBe(list);
    for (const empty of [undefined, null, '', []]) expect(normalizeName(empty)).toBeUndefined();
    expect(isComposedName('Fridge')).toBe(false);
    expect(isComposedName(undefined)).toBe(false);
    expect(isComposedName({ type: 'area' })).toBe(true);
    expect(isComposedName(list as NameItem[])).toBe(true);
  });

  it('rejects parts it cannot read, naming the ones it can', () => {
    for (const bad of [[{ type: 'room' }], { type: 'text' }, [{ type: 'entity' }, 'area'], [null], { entity: 'x' }]) {
      expect(() => normalizeName(bad), JSON.stringify(bad)).toThrow(
        /"name" must be text, or parts .*entity, device, area/,
      );
    }
  });

  it('is checked on the card and on each entity', () => {
    const card = (extra: Record<string, unknown>) => normalizeConfig({ type: 'x', entities: ['sensor.a'], ...extra });
    expect(card({ name: parts('entity', 'area') }).entities[0].name).toEqual(parts('entity', 'area'));
    expect(card({ name: [] }).entities[0]).not.toHaveProperty('name');
    expect(() => card({ name: [{ type: 'room' }] })).toThrow(/^"name" must be/);
    expect(() => card({ entities: [{ entity: 'sensor.a', name: { type: 'room' } }] })).toThrow(
      /^Entity 1: "name" must be/,
    );
    // An entity's own name wins over the card's; an empty one of its own falls back to the card's.
    const mixed = card({
      name: parts('area'),
      entities: ['sensor.a', { entity: 'sensor.b', name: 'B' }, { entity: 'sensor.c', name: [] }],
    });
    expect(mixed.entities.map((e) => e.name)).toEqual([parts('area'), 'B', parts('area')]);
  });
});

describe('nameParts', () => {
  it('reads the entity, its device, the device above it, the area and the floor', () => {
    const hass = home();
    expect(nameParts('sensor.fridge_power', hass.states['sensor.fridge_power'], hass)).toEqual({
      entity: 'Power',
      device: 'Fridge',
      parent_device: 'Zigbee hub',
      area: 'Kitchen',
      floor: 'Ground floor',
    });
  });

  it('takes the name somebody gave a device, and the area set on the entity over the device’s', () => {
    const hass = home();
    expect(nameParts('sensor.renamed', hass.states['sensor.renamed'], hass)).toEqual({
      entity: 'Power',
      device: 'Cold box',
      area: 'Office',
    });
  });

  it('leaves the entity part out when it is the device’s name, and drops a device prefix', () => {
    const hass = home();
    expect(nameParts('sensor.fridge', hass.states['sensor.fridge'], hass).entity).toBeUndefined();
    expect(nameParts('sensor.fridge_door', hass.states['sensor.fridge_door'], hass).entity).toBe('Door');
    hass.entities!['sensor.fridge'].name = 'Fridge';
    expect(nameParts('sensor.fridge', hass.states['sensor.fridge'], hass).entity).toBeUndefined();
  });

  it('goes by the friendly name without a device or a registry entry', () => {
    const hass = home();
    expect(nameParts('sensor.helper', hass.states['sensor.helper'], hass)).toEqual({
      entity: 'Helper',
      area: 'Office',
    });
    hass.entities!['sensor.helper'].name = null;
    expect(nameParts('sensor.helper', hass.states['sensor.helper'], hass).entity).toBe('Helper');
    expect(nameParts('sensor.loose', hass.states['sensor.loose'], hass)).toEqual({ entity: 'Loose sensor' });
    expect(nameParts('sensor.gone', undefined, hass)).toEqual({});
  });
});

describe('composeName', () => {
  const compose = (items: NameItem[], id = 'sensor.fridge_power', hass = home()) =>
    composeName(items, id, hass.states[id], hass);

  it('joins the parts in the order written, with text between them', () => {
    expect(compose(parts('entity', 'area'))).toBe('Power Kitchen');
    expect(compose(parts('area', 'device', 'entity'))).toBe('Kitchen Fridge Power');
    expect(compose(parts('floor', 'parent_device'))).toBe('Ground floor Zigbee hub');
    expect(compose([{ type: 'area' }, { type: 'text', text: '·' }, { type: 'entity' }])).toBe('Kitchen · Power');
    expect(
      compose([
        { type: 'text', text: 'Cold' },
        { type: 'text', text: 'store' },
      ]),
    ).toBe('Cold store');
  });

  it('leaves out a part the entity has none of', () => {
    expect(compose(parts('entity', 'floor', 'area'), 'sensor.helper')).toBe('Helper Office');
    expect(compose(parts('device', 'area'), 'sensor.loose')).toBe('');
  });

  it('uses the device’s name for an entity named after its device, once', () => {
    expect(compose(parts('entity', 'area'), 'sensor.fridge')).toBe('Fridge Kitchen');
    expect(compose(parts('device', 'entity'), 'sensor.fridge')).toBe('Fridge');
  });
});

describe('entityName', () => {
  const name = (config: unknown, id = 'sensor.fridge_power', hass = home()) =>
    entityName(normalizeName(config), id, hass.states[id], hass);

  it('shows text as written and the friendly name when nothing is set', () => {
    expect(name('My fridge')).toBe('My fridge');
    expect(name(undefined)).toBe('Fridge Power');
    expect(name(undefined, 'sensor.gone')).toBe('sensor.gone');
  });

  it('puts parts together, falling back to the friendly name when they come to nothing', () => {
    expect(name(parts('entity', 'area'))).toBe('Power Kitchen');
    expect(name({ type: 'area' })).toBe('Kitchen');
    expect(name(parts('floor'), 'sensor.helper')).toBe('Helper');
    expect(name(parts('area'), 'sensor.gone')).toBe('sensor.gone');
  });

  it('lets Home Assistant put the parts together where its frontend can', () => {
    const hass = home();
    hass.formatEntityName = vi.fn(() => 'From Home Assistant');
    const items = parts('entity', 'area');
    expect(name(items, 'sensor.fridge_power', hass)).toBe('From Home Assistant');
    expect(hass.formatEntityName).toHaveBeenCalledWith(hass.states['sensor.fridge_power'], items);
    // Text never goes through it, and neither does an entity with no state to hand it.
    expect(name('My fridge', 'sensor.fridge_power', hass)).toBe('My fridge');
    expect(name(items, 'sensor.gone', hass)).toBe('sensor.gone');
    expect(hass.formatEntityName).toHaveBeenCalledTimes(1);
    // Nothing back, or an error: the card's own reading.
    hass.formatEntityName = () => '';
    expect(name(items, 'sensor.fridge_power', hass)).toBe('Power Kitchen');
    hass.formatEntityName = () => {
      throw new Error('no');
    };
    expect(name(items, 'sensor.fridge_power', hass)).toBe('Power Kitchen');
  });

  it('names every entity on a card the card’s way, and one its own', () => {
    const hass = home();
    const config = normalizeConfig({
      type: 'x',
      name: parts('entity', 'area'),
      entities: ['sensor.fridge_power', { entity: 'sensor.helper', name: parts('area', 'entity') }, 'sensor.loose'],
    });
    const resolved = resolveEntities(config, hass);
    expect(resolved.map((e) => e.name)).toEqual(['Power Kitchen', 'Office Helper', 'Loose sensor']);
    expect(resolved[0].label).toBe('Power Kitchen, 85.0');
  });
});
