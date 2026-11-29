import type { GaugeOptions } from './gauge';
import type { Rule } from './fill';
export type StyleName =
  | 'bar'
  | 'thin'
  | 'segmented'
  | 'tank'
  | 'battery'
  | 'ring'
  | 'needle'
  | 'arc'
  | 'line'
  | 'column'
  | 'area'
  | 'combined'
  | 'pie'
  | 'rings'
  | 'pictograph'
  | 'waffle'
  | 'histogram'
  | 'scatter'
  | 'bubble'
  | 'heatmap'
  | 'spiral'
  | 'box'
  | 'funnel'
  | 'radar'
  | 'polar_area'
  | 'treemap'
  | 'marimekko'
  | 'sunburst'
  | 'icicle'
  | 'grouped_bars'
  | 'bullet'
  | 'lollipop'
  | 'waterfall'
  | 'slope'
  | 'dumbbell'
  | 'range_area'
  | 'sparkline'
  | 'streamgraph'
  | 'candlestick'
  | 'violin'
  | 'beeswarm'
  | 'strip_plot'
  | 'sankey'
  | 'chord'
  | 'timeline'
  | 'state_duration'
  | 'climate'
  | 'wind_rose'
  | 'day_clock'
  | 'cycle_plot'
  | 'trend'
  | 'duration_curve';
export const STYLE_NAMES: StyleName[] = [
  'bar',
  'thin',
  'segmented',
  'tank',
  'battery',
  'ring',
  'needle',
  'arc',
  'line',
  'column',
  'area',
  'combined',
  'pie',
  'rings',
  'pictograph',
  'waffle',
  'histogram',
  'scatter',
  'bubble',
  'heatmap',
  'spiral',
  'box',
  'funnel',
  'radar',
  'polar_area',
  'treemap',
  'marimekko',
  'sunburst',
  'icicle',
  'grouped_bars',
  'bullet',
  'lollipop',
  'waterfall',
  'slope',
  'dumbbell',
  'range_area',
  'sparkline',
  'streamgraph',
  'candlestick',
  'violin',
  'beeswarm',
  'strip_plot',
  'sankey',
  'chord',
  'timeline',
  'state_duration',
  'climate',
  'wind_rose',
  'day_clock',
  'cycle_plot',
  'trend',
  'duration_curve',
];
export type SortMode = 'none' | 'ascending' | 'descending';
/** A number, or a string naming an entity whose state supplies the number. */
export type Limit = number | string;
export interface Band {
  /** Where the band starts: a number, or an entity whose state supplies it. */
  from: Limit;
  color: string;
  label?: string;
  /** Icon shown while the value is in this band. */
  icon?: string;
}
/** A band with its start read: what the card draws with. */
export interface ResolvedBand extends Band {
  from: number;
}
export interface ActionConfig {
  action: string;
  [key: string]: unknown;
}
/** What a name part reads from the registries. */
export type NamePartType = 'entity' | 'device' | 'area' | 'floor' | 'parent_device';
/** One part of a name, as Home Assistant's own cards write them: `- type: area`. */
export type NameItem = { type: NamePartType } | { type: 'text'; text: string };
/** A name: text shown as written, or the parts it is put together from (see name.ts). */
export type NameConfig = string | NameItem | NameItem[];
export interface EntityOptions {
  name?: NameConfig;
  icon?: string;
  min?: Limit;
  max?: Limit;
  target?: Limit;
  unit?: string;
  decimals?: number;
  severity?: Band[];
  tap_action?: ActionConfig;
  hold_action?: ActionConfig;
  double_tap_action?: ActionConfig;
}
export interface EntityConfig extends EntityOptions {
  entity: string;
  /** Read this attribute as the value instead of the state. */
  attribute?: string;
  /** Draw these states (or attribute values) as these numbers, e.g. heating: 100, idle: 0. */
  state_map?: Record<string, number>;
  /** Charts: this series' colour (a palette name or any CSS colour). */
  color?: string;
  /** Line and area charts: smooth, straight or step. */
  curve?: string;
  /** Line charts: draw this series dashed. */
  dash?: boolean;
  /** Line charts: this series' line width in px (else the card's). */
  line_width?: number;
  /** Line charts: a dot at each reading (else the card's setting). */
  dots?: boolean;
  /** Line charts: draw this series above the others. */
  on_top?: boolean;
  /** Work the value out from other entities ("a - b"), each named in `vars` (see formula.ts). */
  formula?: string;
  /** The entity each name in `formula` reads. */
  vars?: Record<string, string>;
}
export interface ShowOptions {
  name: boolean;
  value: boolean;
  icon: boolean;
  target: boolean;
  legend: boolean;
}
export interface CardConfig extends EntityOptions {
  type: string;
  /** Also show every entity matching these. */
  include?: Record<string, string | string[]>;
  /** Leave out matched entities matching any of these. */
  exclude?: Record<string, string | string[]>;
  hide_unavailable?: boolean;
  /** Show at most this many, after sorting. */
  limit?: number;
  title?: string;
  style?: StyleName;
  entities?: (string | EntityConfig)[];
  show?: Partial<ShowOptions>;
  sort?: SortMode;
  columns?: number;
  animate?: boolean;
  /** Colour each icon with its current band's colour. */
  color_icon?: boolean;
  /** Bars and gauges: shade each fill from its colour to a lighter one (default); `false` fills it flat. */
  gradient?: boolean;
  [key: string]: unknown;
}
/** Card-level options overlaid by the entity's own. */
export interface MergedEntity extends EntityOptions {
  entity: string;
  attribute?: string;
  formula?: string;
  vars?: Record<string, string>;
  state_map?: Record<string, number>;
  min: Limit;
  max: Limit;
  severity: Band[];
  tap_action: ActionConfig;
  hold_action: ActionConfig;
  double_tap_action: ActionConfig;
  /** Ring, arc and needle: angles, centre text and tick labels (the card's). */
  gauge?: GaugeOptions;
}
export interface NormalizedConfig {
  title?: string;
  include?: Rule;
  exclude?: Rule;
  hideUnavailable: boolean;
  limit?: number;
  /** The card's own options, which matched entities inherit. */
  cardOptions: EntityOptions;
  style: StyleName;
  entities: MergedEntity[];
  show: ShowOptions;
  sort: SortMode;
  columns?: number;
  animate: boolean;
  colorIcon: boolean;
  /** Fills shade towards a lighter colour; `false` draws them in one flat colour. */
  gradient: boolean;
  /** Card-level bands, for the legend. */
  legendBands: Band[];
}
export interface HassEntity {
  entity_id: string;
  state: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  attributes: Record<string, any>;
  last_changed?: string;
  last_updated?: string;
}
export interface HomeAssistant {
  states: Record<string, HassEntity>;
  entities?: Record<
    string,
    {
      entity_id: string;
      /** The entity's own name, without its device's. */
      name?: string | null;
      display_precision?: number;
      icon?: string;
      device_id?: string | null;
      area_id?: string | null;
      labels?: string[];
      hidden?: boolean;
    }
  >;
  devices?: Record<
    string,
    {
      id: string;
      name?: string | null;
      name_by_user?: string | null;
      via_device_id?: string | null;
      area_id?: string | null;
      labels?: string[];
    }
  >;
  areas?: Record<string, { area_id: string; name?: string; floor_id?: string | null }>;
  floors?: Record<string, { floor_id: string; name?: string }>;
  locale?: {
    language: string;
    number_format?: string;
    time_format?: string;
    /** `server` uses `config.time_zone`; `local` (the default) the browser's. */
    time_zone?: string;
    /** `language`, or a weekday name such as `monday`. */
    first_weekday?: string;
  };
  language?: string;
  themes?: { darkMode?: boolean; theme?: string };
  formatEntityState?(stateObj: HassEntity, state?: string): string;
  /** Home Assistant's websocket call; charts load history and statistics with it. */
  callWS?<T>(msg: Record<string, unknown>): Promise<T>;
  /** Home Assistant's REST call (path after `/api/`); calendar annotations load events with it. */
  callApi?<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    parameters?: Record<string, unknown>,
  ): Promise<T>;
  config?: { time_zone?: string; currency?: string };
  formatEntityAttributeValue?(stateObj: HassEntity, attribute: string, value?: unknown): string;
  /** Home Assistant's own reading of a name written as parts (frontends that have the name picker). */
  formatEntityName?(stateObj: HassEntity, name?: NameConfig, options?: { separator?: string }): string;
}
