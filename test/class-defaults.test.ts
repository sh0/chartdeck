import { afterEach, describe, expect, it } from 'vitest';
import { makeHass } from './helpers/hass';
import { BAND_PRESETS } from '../src/bands';
import { classDefaults, limitsUnset, withClassDefaults } from '../src/class-defaults';
import type { CardConfig } from '../src/types';

for (const tag of [
  'ha-form',
  'ha-expansion-panel',
  'ha-selector',
  'ha-entity-picker',
  'ha-icon-picker',
  'ha-icon-button',
  'ha-switch',
]) {
  if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement {});
}
const { ChartdeckCard } = await import('../src/chartdeck-card');

const hass = makeHass({
  'sensor.lounge': ['21.4', { device_class: 'temperature', unit_of_measurement: '°C' }],
  'sensor.hall': ['19.0', { device_class: 'temperature', unit_of_measurement: '°C' }],
  'sensor.porch': ['70', { device_class: 'temperature', unit_of_measurement: '°F' }],
  'sensor.oven': ['500', { device_class: 'temperature', unit_of_measurement: 'K' }],
  'sensor.phone': ['64', { device_class: 'battery', unit_of_measurement: '%' }],
  'sensor.remote': ['14', { device_class: 'battery', unit_of_measurement: '%' }],
  'sensor.volts': ['3.1', { device_class: 'battery', unit_of_measurement: 'V' }],
  'sensor.humidity': ['48', { device_class: 'humidity', unit_of_measurement: '%' }],
  'sensor.plain': ['5', {}],
});

describe('device-class defaults', () => {
  it('gives a temperature 10–30 °C and the Temperature bands', () => {
    expect(classDefaults(hass, ['sensor.lounge', { entity: 'sensor.hall' }])).toEqual({
      deviceClass: 'temperature',
      min: 10,
      max: 30,
      severity: BAND_PRESETS.temperature,
    });
  });

  it('scales the temperature range and bands for °F', () => {
    expect(classDefaults(hass, ['sensor.porch'])).toEqual({
      deviceClass: 'temperature',
      min: 50,
      max: 86,
      severity: [
        { from: -58, color: 'blue', label: 'Cold' },
        { from: 61, color: 'green' },
        { from: 75, color: 'amber' },
        { from: 82, color: 'red', label: 'Hot' },
      ],
    });
  });

  it('follows the unit the card shows, not only the sensor', () => {
    expect(classDefaults(hass, [{ entity: 'sensor.porch', unit: '°C' }])?.max).toBe(30);
    expect(classDefaults(hass, ['sensor.porch'], '°C')?.max).toBe(30);
    expect(classDefaults(hass, ['sensor.lounge'], '°F')?.max).toBe(86);
  });

  it('gives a battery 0–100 and the Battery (low is bad) bands', () => {
    expect(classDefaults(hass, ['sensor.phone', 'sensor.remote'])).toEqual({
      deviceClass: 'battery',
      min: 0,
      max: 100,
      severity: BAND_PRESETS.battery,
    });
  });

  it('hands out copies, never the presets themselves', () => {
    const defaults = classDefaults(hass, ['sensor.phone'])!;
    expect(defaults.severity).not.toBe(BAND_PRESETS.battery);
    expect(defaults.severity[0]).not.toBe(BAND_PRESETS.battery![0]);
  });

  it('gives nothing for classes without a preset, other units, mixes, attributes and formulas', () => {
    expect(classDefaults(hass, ['sensor.humidity'])).toBeUndefined();
    expect(classDefaults(hass, ['sensor.plain'])).toBeUndefined();
    expect(classDefaults(hass, ['sensor.oven'])).toBeUndefined();
    expect(classDefaults(hass, ['sensor.volts'])).toBeUndefined();
    expect(classDefaults(hass, ['sensor.lounge', 'sensor.phone'])).toBeUndefined();
    expect(classDefaults(hass, ['sensor.lounge', 'sensor.porch'])).toBeUndefined();
    expect(classDefaults(hass, ['sensor.phone', 'sensor.plain'])).toBeUndefined();
    expect(classDefaults(hass, [{ entity: 'sensor.phone', attribute: 'level' }])).toBeUndefined();
    expect(
      classDefaults(hass, [{ entity: 'sensor.phone', formula: 'a', vars: { a: 'sensor.phone' } }]),
    ).toBeUndefined();
    expect(classDefaults(hass, ['sensor.missing'])).toBeUndefined();
    expect(classDefaults(hass, [])).toBeUndefined();
    expect(classDefaults(undefined, ['sensor.phone'])).toBeUndefined();
  });

  it('fills in only a card that sets none of min, max and bands', () => {
    const base: CardConfig = { type: 'custom:chartdeck-card', entities: ['sensor.lounge'] };
    expect(limitsUnset(base)).toBe(true);
    expect(withClassDefaults(base, hass)).toEqual({
      ...base,
      min: 10,
      max: 30,
      severity: BAND_PRESETS.temperature,
    });
    for (const own of [{ min: 0 }, { max: '50' }, { min: 'sensor.plain' }, { severity: [] }]) {
      const config = { ...base, ...own } as CardConfig;
      expect(limitsUnset(config)).toBe(false);
      expect(withClassDefaults(config, hass)).toBe(config);
    }
    const mixed = { ...base, entities: ['sensor.lounge', 'sensor.phone'] };
    expect(withClassDefaults(mixed, hass)).toBe(mixed);
  });
});

describe('starter config', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('starts sensors of one kind with their defaults', () => {
    const batteries = makeHass({
      'sensor.phone': ['64', { device_class: 'battery', unit_of_measurement: '%' }],
      'sensor.remote': ['14', { device_class: 'battery', unit_of_measurement: '%' }],
    });
    expect(ChartdeckCard.getStubConfig(batteries)).toEqual({
      type: 'custom:chartdeck-card',
      style: 'bar',
      entities: ['sensor.phone', 'sensor.remote'],
      min: 0,
      max: 100,
      severity: BAND_PRESETS.battery,
    });
  });

  it('leaves a mix of kinds on the plain starter', () => {
    expect(ChartdeckCard.getStubConfig(hass)).toEqual({
      type: 'custom:chartdeck-card',
      style: 'bar',
      entities: ['sensor.phone', 'sensor.remote', 'sensor.volts'],
    });
  });
});
