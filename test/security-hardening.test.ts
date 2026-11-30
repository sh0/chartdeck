import { describe, expect, it } from 'vitest';
import { assertSafeColors, baseColor, isSafeColor, solidColor } from '../src/bands';
import { valueAxis } from '../src/chart/axes';
import { columnTable, MAX_COLUMN_SLOTS } from '../src/chart/columns';
import { drawable, MAX_DIAL_MARKS } from '../src/chart/day-clock';
import { csvField } from '../src/chart/export';
import { MAX_GROUP_LEVELS, splitGroup } from '../src/chart/hierarchy';
import { binEdges } from '../src/chart/histogram';
import { stateColor } from '../src/chart/timeline';
import { normalizeConfig } from '../src/config';
import { parsePeriod } from '../src/history/period';
import { prune } from '../src/history/store';
import { maxOf, minOf } from '../src/minmax';
import { fitStatusText, MAX_STATUS_CHARS } from '../src/status-text';
import type { CardConfig } from '../src/types';

describe('colours in style strings', () => {
  it('passes real colours', () => {
    for (const c of [
      'red',
      '#1fae7a',
      '#1fae7a80',
      'rgb(0 0 0 / 50%)',
      'rgba(1, 2, 3, 0.5)',
      'hsl(120deg 50% 50%)',
      'var(--my-color, #fff)',
      'color-mix(in srgb, red 80%, #fff)',
    ]) {
      expect(isSafeColor(c), c).toBe(true);
    }
  });

  it('refuses a colour that starts a declaration of its own or loads a file', () => {
    for (const c of [
      'red;position:fixed;inset:0',
      'red;background:url(https://example.com/x.png)',
      'url(https://example.com/x.png)',
      'URL (x)',
      'red}body{display:none',
      'image-set("https://example.com/x.png" 1x)',
      'x'.repeat(201),
    ]) {
      expect(isSafeColor(c), c).toBe(false);
    }
    expect(isSafeColor(undefined)).toBe(false);
  });

  it('draws an unsafe colour as grey', () => {
    expect(baseColor('red;position:fixed')).toBe('#8e919a');
    expect(solidColor('red;position:fixed')).toBe('#8e919a');
    expect(baseColor('red')).toBe('var(--error-color, #ef3b5a)');
    expect(baseColor('#123456')).toBe('#123456');
  });

  it('checks every colour option in a config, however deep', () => {
    expect(() => assertSafeColors({ color: 'red', color_by: 'entity', state_colors: { on: 'amber' } })).not.toThrow();
    expect(() => assertSafeColors({ entities: [{ entity: 'sensor.a', color: 'red;top:0' }] })).toThrow(/plain colour/);
    expect(() => assertSafeColors({ state_colors: { on: 'red;top:0' } })).toThrow(/plain colour/);
    expect(() => assertSafeColors({ annotations: [{ type: 'line', color: 'url(x)' }] })).toThrow(/plain colour/);
    expect(() => assertSafeColors({ shade_color: 'a;b' })).toThrow(/shade_color/);
    // Text that is not a colour option is left alone.
    expect(() => assertSafeColors({ title: 'a; b: url(x)' })).not.toThrow();
  });

  it('refuses the config', () => {
    const bad = { type: 'custom:chartdeck-card', entities: [{ entity: 'sensor.a', color: 'red;inset:0' }] };
    expect(() => normalizeConfig(bad as unknown as CardConfig)).toThrow(/plain colour/);
    const worse = { type: 'custom:chartdeck-card', entities: ['sensor.a'], severity: [{ from: 0, color: 'url(x)' }] };
    expect(() => normalizeConfig(worse as unknown as CardConfig)).toThrow(/plain colour/);
  });
});

describe('value axis with extreme readings', () => {
  it('still gives ordinary ticks', () => {
    expect(valueAxis([20, 22], {}, 4).ticks.length).toBeGreaterThan(2);
    expect(valueAxis([0, 100], { min: 0, max: 100 }, 4).ticks).toEqual([0, 50, 100]);
  });

  it('returns for readings whose span overflows', () => {
    const axis = valueAxis([-1e308, 1e308], {}, 4);
    expect(axis.ticks.length).toBeLessThan(1002);
    expect(axis.domain.every(Number.isFinite)).toBe(true);
  });

  it('returns for readings too large to step between', () => {
    for (const data of [
      [1e16, 1e16 + 2],
      [2e16, 2e16 + 4],
    ] as [number, number][]) {
      const axis = valueAxis(data, {}, 4);
      expect(axis.ticks.length).toBeLessThan(1002);
      expect(axis.domain[1]).toBeGreaterThanOrEqual(axis.domain[0]);
    }
  });

  it('returns for fixed ends at the edge of what a number holds', () => {
    expect(valueAxis([0, 1], { min: -1e308, max: 1e308 }, 4).ticks.length).toBeLessThan(1002);
    expect(valueAxis([0, 1], { min: 2e16, max: 2e16 + 4 }, 4).ticks.length).toBeLessThan(1002);
  });
});

describe('histogram bins with extreme readings', () => {
  it('returns for a span that overflows', () => {
    expect(binEdges(-1e308, 1e308).length).toBeLessThan(500);
  });

  it('returns for readings too large to step between', () => {
    expect(binEdges(1e16, 1e16 + 2).length).toBeLessThan(500);
    expect(binEdges(0, 100, { width: 1e-300 }).length).toBeLessThan(500);
  });

  it('still bins ordinary readings', () => {
    const edges = binEdges(0, 100);
    expect(edges[0]).toBe(0);
    expect(edges[edges.length - 1]).toBe(100);
    expect(edges.length).toBeGreaterThan(5);
  });
});

describe('min and max of long lists', () => {
  it('match Math.min and Math.max', () => {
    expect(minOf([3, 1, 2])).toBe(1);
    expect(maxOf([3, 1, 2])).toBe(3);
    expect(minOf([])).toBe(Infinity);
    expect(maxOf([])).toBe(-Infinity);
    expect(minOf([1, NaN])).toBeNaN();
    expect(maxOf([NaN, 1])).toBeNaN();
  });

  it('take a list too long to spread', () => {
    const values = Array.from({ length: 400_000 }, (_, i) => i);
    expect(minOf(values)).toBe(0);
    expect(maxOf(values)).toBe(399_999);
  });
});

describe('CSV export', () => {
  it('stops a spreadsheet running text as a formula', () => {
    expect(csvField('=HYPERLINK("https://example.com","x")')).toBe(`"'=HYPERLINK(""https://example.com"",""x"")"`);
    expect(csvField('+1')).toBe("'+1");
    expect(csvField('-1')).toBe("'-1");
    expect(csvField('@a')).toBe("'@a");
  });

  it('leaves numbers and ordinary text alone', () => {
    expect(csvField(-5)).toBe('-5');
    expect(csvField('°C')).toBe('°C');
    expect(csvField('a,b')).toBe('"a,b"');
  });
});

describe('state colours', () => {
  it('reads only the colours the card set', () => {
    for (const state of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(() => stateColor(state, 'sensor', { on: 'amber' })).not.toThrow();
    }
    expect(stateColor('on', 'sensor', { on: 'amber' }).color).toBe('var(--warning-color, #f59e0b)');
  });
});

describe('status text', () => {
  it('cuts text far longer than fits before measuring it', () => {
    const started = Date.now();
    const fitted = fitStatusText('a '.repeat(40_000));
    expect(Date.now() - started).toBeLessThan(1000);
    expect(fitted.lines.join(' ').length).toBeLessThanOrEqual(MAX_STATUS_CHARS);
  });

  it('fits ordinary text as before', () => {
    expect(fitStatusText('Heating').lines).toEqual(['Heating']);
    expect(fitStatusText('Partly cloudy today').lines.length).toBe(2);
  });
});

describe('period length', () => {
  it('takes ordinary periods', () => {
    expect(parsePeriod({ last: 12, unit: 'month' }).last).toBe(12);
    expect(parsePeriod({ last: 520, unit: 'week' }).last).toBe(520);
  });

  it('refuses a period of centuries', () => {
    expect(() => parsePeriod({ last: 5200, unit: 'week' })).toThrow(/10 years/);
    expect(() => parsePeriod({ last: 1, unit: 'day', offset: 1e9 })).toThrow(/offset/);
  });
});

describe('live history', () => {
  it('lets go of readings the range has rolled past, keeping the one that carries in', () => {
    const points = Array.from({ length: 2000 }, (_, t) => ({ t, v: t }));
    expect(prune(points, 1500)).toBe(true);
    expect(points[0].t).toBe(1499);
    expect(points.length).toBe(501);
  });

  it('leaves a short tail alone', () => {
    const points = Array.from({ length: 100 }, (_, t) => ({ t, v: t }));
    expect(prune(points, 50)).toBe(false);
    expect(points.length).toBe(100);
  });
});

describe('work that grows with the data', () => {
  it('draws no more columns than can be told apart', () => {
    const points = Array.from({ length: 50_000 }, (_, t) => ({ t, v: t }));
    const table = columnTable([points], 50_000);
    expect(table.times.length).toBeLessThanOrEqual(MAX_COLUMN_SLOTS);
    expect(table.times.length).toBeGreaterThan(MAX_COLUMN_SLOTS / 2);
  });

  it('joins dial marks a device made by switching every second', () => {
    const busy = Array.from({ length: 40_000 }, (_, i) => ({ start: i * 2000, end: i * 2000 + 1000 }));
    expect(drawable(busy).length).toBeLessThanOrEqual(MAX_DIAL_MARKS);
    const calm = [
      { start: 0, end: 10 },
      { start: 20, end: 30 },
    ];
    expect(drawable(calm)).toBe(calm);
  });

  it('reads a group path only so deep', () => {
    expect(splitGroup('Ground floor / Kitchen')).toEqual(['Ground floor', 'Kitchen']);
    expect(splitGroup('a/'.repeat(500)).length).toBe(MAX_GROUP_LEVELS);
  });
});
