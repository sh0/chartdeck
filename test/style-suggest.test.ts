import { describe, expect, it } from 'vitest';
import { makeHass } from './helpers/hass';
import { entityTraits, suggestStyles } from '../src/editor/style-suggest';

const hass = makeHass({
  'sensor.lounge': ['21.4', { device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }],
  'sensor.cupboard': ['19', { device_class: 'temperature', unit_of_measurement: '°C' }],
  'sensor.phone': ['64', { device_class: 'battery', unit_of_measurement: '%', state_class: 'measurement' }],
  'sensor.house': ['780', { device_class: 'power', unit_of_measurement: 'W', state_class: 'measurement' }],
  'sensor.meter': ['12.5', { device_class: 'energy', unit_of_measurement: 'kWh', state_class: 'total_increasing' }],
  'sensor.cpu': ['12', { unit_of_measurement: '%', state_class: 'measurement' }],
  'sensor.count': ['3', {}],
  'binary_sensor.door': ['off', { device_class: 'door' }],
  'climate.hall': ['heat', { current_temperature: 20 }],
});
const styles = (id: string) => suggestStyles(entityTraits(hass, id)).map((s) => s.style);

describe('style suggestions', () => {
  it('reads unit, device class and history from the state', () => {
    expect(entityTraits(hass, 'sensor.lounge')).toEqual({
      domain: 'sensor',
      numeric: true,
      unit: '°C',
      deviceClass: 'temperature',
      hasHistory: true,
    });
    expect(entityTraits(hass, 'sensor.cupboard')!.hasHistory).toBe(false);
    expect(entityTraits(hass, 'binary_sensor.door')).toMatchObject({ numeric: false, hasHistory: true });
    expect(entityTraits(hass, 'sensor.missing')).toBeUndefined();
    expect(entityTraits(undefined, 'sensor.lounge')).toBeUndefined();
  });

  it('suggests a dial and history charts for a temperature, the dial matching its unit', () => {
    expect(suggestStyles(entityTraits(hass, 'sensor.lounge'))).toEqual([
      { style: 'arc', reason: 'unit' },
      { style: 'line', reason: 'history' },
      { style: 'histogram', reason: 'purpose' },
      { style: 'trend', reason: 'purpose' },
    ]);
  });

  it('leaves history charts out for a number without history, and fills up with value styles', () => {
    expect(styles('sensor.cupboard')).toEqual(['arc', 'bar', 'ring']);
    expect(styles('sensor.count')).toEqual(['arc', 'bar', 'ring']);
  });

  it('fits batteries, power, energy, percentages, states and thermostats', () => {
    expect(styles('sensor.phone')).toEqual(['battery', 'bar', 'ring', 'line']);
    expect(styles('sensor.house')).toEqual(['needle', 'line', 'heatmap', 'trend']);
    expect(styles('sensor.meter')).toEqual(['column', 'line', 'heatmap', 'bar']);
    expect(styles('sensor.cpu')).toEqual(['bar', 'ring', 'line', 'trend']);
    expect(styles('binary_sensor.door')).toEqual(['timeline', 'state_duration', 'day_clock']);
    expect(styles('climate.hall')).toEqual(['climate', 'state_duration', 'timeline']);
  });

  it('never suggests more than four, or anything for an unknown entity', () => {
    for (const id of Object.keys(hass.states)) expect(styles(id).length).toBeLessThanOrEqual(4);
    expect(suggestStyles(undefined)).toEqual([]);
  });
});
