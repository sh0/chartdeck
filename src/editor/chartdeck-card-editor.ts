import { LitElement, css, html, nothing } from 'lit';
import type { TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { localize } from '../localize';
import { STYLE_NAMES } from '../types';
import type { Band, CardConfig, HomeAssistant, Limit, StyleName } from '../types';
import { entityId, fireConfigChanged, setOption } from './edit';
import {
  ACTION_FIELDS,
  COLOUR_TOGGLE_FIELDS,
  DISPLAY_FIELDS,
  DISPLAY_TOGGLE_FIELDS,
  GAUGE_FIELDS,
  GRADIENT_TOGGLE_FIELDS,
  TITLE_FIELDS,
  actionsSchema,
  applyFormData,
  deepEqual,
  displaySchema,
  formData,
  gaugeSchema,
  RULE_FIELDS,
  ruleSchema,
  titleSchema,
} from './schemas';
import type { FieldBinding } from './schemas';

/** The export menu's switch, in the Display section of chart styles. */
const EXPORT_FIELDS: FieldBinding[] = [{ name: 'export', path: ['export'], default: false }];

import { thumbnail } from './thumbnails';
import { cardConditionFields, conditionFields } from './condition-fields';
import { GRADIENT_STYLES, STYLES, STYLE_GROUPS, isChart } from '../styles/index';
import type { StyleGroup } from '../styles/index';
import { entityTraits, suggestStyles } from './style-suggest';
import type { Suggestion } from './style-suggest';
import { ICON_CHEVRON_DOWN, ICON_PLUS, ICON_SEARCH } from './icons';
import { sensorUnit } from './entities-editor';
import './bands-editor';
import './entities-editor';
import './limit-field';
import { GROUP_LEVELS } from '../chart/hierarchy';
import { entityName } from '../name';
import { LanguageController } from '../language-controller';
import { withCumulativeFields } from '../history/transform-cumulative';
import { withDerivativeFields } from '../history/transform-derivative';
import { withRollingFields } from '../history/transform-rolling';
import { withCostFields } from './cost-editor';
import { computeHelper } from './helper';
import { presetFor } from './bands-editor';
import { limitMode } from './limit-field';
import { classDefaults, withClassDefaults } from '../class-defaults';
import type { ClassDefaults } from '../class-defaults';

/** A rule with at least one key set (an empty `include: {}` doesn't count). */
function hasRule(rule: unknown): boolean {
  return !!rule && typeof rule === 'object' && Object.keys(rule).length > 0;
}

/** Styles whose `group_by` groups entities by place rather than readings by time. */
const HIERARCHY_STYLES: StyleName[] = ['treemap', 'sunburst', 'icicle', 'radar', 'marimekko'];
/** Styles with the gauge options (angles, centre text, tick labels). */
const GAUGE_STYLES: StyleName[] = ['ring', 'arc', 'needle'];

interface CardHelpers {
  createCardElement(config: Record<string, unknown>): Promise<HTMLElement>;
}

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<CardHelpers>;
  }
}

/** Make Home Assistant load its lazily-loaded form and pickers by asking a core card for its editor. */
export async function loadHaComponents(): Promise<void> {
  if (customElements.get('ha-entity-picker')) return;
  if (typeof window.loadCardHelpers !== 'function') return;
  try {
    const helpers = await window.loadCardHelpers();
    const card = await helpers.createCardElement({ type: 'entities', entities: [] });
    const ctor = card?.constructor as { getConfigElement?: () => Promise<unknown> } | undefined;
    await ctor?.getConfigElement?.();
  } catch {
    // Not running inside Home Assistant's frontend; nothing to load.
  }
}

export class ChartdeckCardEditor extends LitElement {
  // Draws again once the user's language arrives.
  protected readonly languageController = new LanguageController(this);

  static properties = {
    hass: { attribute: false },
    _config: { state: true },
    _notice: { state: true },
    _focusStyle: { state: true },
    _query: { state: true },
    _openGroups: { state: true },
    _rulesOpen: { state: true },
    _excludeOpen: { state: true },
  };

  static styles = css`
    :host {
      display: block;
    }
    .title {
      display: block;
      margin-bottom: 16px;
    }
    ha-expansion-panel {
      display: block;
      margin-bottom: 8px;
    }
    .panel {
      padding: 8px 0;
    }
    .toggles {
      margin-bottom: 16px;
    }
    .toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 48px;
    }
    .toggle span {
      flex: 1;
      cursor: pointer;
    }
    .rules-add {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-top: 12px;
      padding: 6px 12px;
      border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
      border-radius: 8px;
      background: none;
      color: var(--primary-color);
      font: inherit;
      cursor: pointer;
    }
    .rules-link {
      margin-top: 12px;
      padding: 4px 0;
      border: none;
      background: none;
      color: var(--primary-color);
      font: inherit;
      font-size: 0.875em;
      cursor: pointer;
    }
    .rules-add:focus-visible,
    .rules-link:focus-visible {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: 2px;
    }
    .rules-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .rules-add ha-svg-icon,
    .rules-link ha-svg-icon {
      --mdc-icon-size: 18px;
    }
    [data-rules]:focus {
      outline: none;
    }
    .rules-add-help {
      margin: 4px 0 0;
      color: var(--secondary-text-color);
      font-size: 0.875em;
    }
    .rules-heading {
      margin: 16px 0 4px;
      font-weight: 500;
    }
    .rules-help,
    .gauge-help,
    .class-hint {
      margin: 0 0 8px;
      color: var(--secondary-text-color);
      font-size: 0.875em;
    }
    .section-limits {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .style-purpose {
      margin: 0 0 12px;
      color: var(--secondary-text-color);
      font-size: 0.875em;
    }
    .style-purpose strong {
      color: var(--primary-text-color);
      font-weight: 500;
    }
    .notice,
    .warning {
      display: block;
      margin: 0 0 12px;
    }
    [hidden] {
      display: none !important;
    }
    .style-search {
      position: relative;
      display: block;
      margin: 0 0 12px;
    }
    .style-search ha-svg-icon {
      position: absolute;
      inset-inline-start: 10px;
      top: 50%;
      transform: translateY(-50%);
      --mdc-icon-size: 20px;
      color: var(--secondary-text-color);
      pointer-events: none;
    }
    .style-search input {
      box-sizing: border-box;
      width: 100%;
      min-height: 40px;
      padding: 8px 12px;
      padding-inline-start: 38px;
      border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
      border-radius: 8px;
      background: none;
      color: var(--primary-text-color);
      font: inherit;
    }
    .style-search input::placeholder {
      color: var(--secondary-text-color);
    }
    .style-search input:focus-visible {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: -1px;
    }
    .suggest {
      margin: 0 0 16px;
    }
    .suggest-heading,
    .all-heading {
      margin: 0 0 6px;
      font-size: 0.875em;
      font-weight: 500;
      color: var(--secondary-text-color);
    }
    .suggest-row {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
      gap: 8px;
    }
    .suggestion .reason {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      color: var(--secondary-text-color);
      font-size: 0.857em;
      line-height: 1.3;
      text-align: center;
    }
    .suggestion[aria-pressed='true'] {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: -1px;
      border-color: transparent;
    }
    .no-match {
      margin: 0 0 8px;
      color: var(--secondary-text-color);
      font-size: 0.875em;
    }
    .group-toggle {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      min-height: 40px;
      margin: 8px 0 6px;
      padding: 0 4px;
      border: none;
      border-radius: 8px;
      background: none;
      color: var(--secondary-text-color);
      font: inherit;
      font-size: 0.875em;
      text-align: start;
      cursor: pointer;
    }
    .group-toggle:focus-visible {
      outline: 2px solid var(--primary-color, #03a9f4);
    }
    .style-groups > [role='group']:first-child .group-toggle {
      margin-top: 0;
    }
    .style-group {
      font-weight: 500;
    }
    .group-preview {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .group-count {
      min-width: 20px;
      padding: 0 6px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--primary-text-color) 8%, transparent);
      font-variant-numeric: tabular-nums;
      text-align: center;
    }
    .group-toggle ha-svg-icon {
      --mdc-icon-size: 20px;
      transition: transform 150ms ease-out;
    }
    .group-toggle[aria-expanded='true'] ha-svg-icon {
      transform: rotate(180deg);
    }
    @media (prefers-reduced-motion: reduce) {
      .group-toggle ha-svg-icon {
        transition: none;
      }
    }
    .styles {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
      gap: 8px;
    }
    .style {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 8px 4px;
      border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
      border-radius: 8px;
      background: none;
      color: var(--primary-text-color);
      font: inherit;
      font-size: 0.875em;
      cursor: pointer;
    }
    .style:focus-visible {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: 2px;
    }
    .style[aria-checked='true'] {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: -1px;
      border-color: transparent;
    }
    .style[aria-checked='true']:focus-visible {
      outline-offset: 2px;
    }
  `;

  declare hass?: HomeAssistant;
  declare _config?: CardConfig;
  /** What the last style change did on its own (a grouping dropped, a sort set), until the next. */
  declare _notice?: string;
  /** The style the arrow keys have moved to in the picker (the selected one until they move). */
  declare _focusStyle?: StyleName;
  /** What the style search box holds. */
  declare _query: string;
  /** The style groups shown open; Bars, Gauges and the chosen style's group until the user folds. */
  declare _openGroups?: Set<StyleGroup>;
  /** A card with no entities opens on the Entities section; decided once, from the first config. */
  private _openEntities?: boolean;
  /** The include (and exclude) pickers are shown: asked for, or a rule is already set. */
  declare _rulesOpen?: boolean;
  /** The exclude pickers are shown: asked for, or an exclude rule is already set. */
  declare _excludeOpen?: boolean;

  /** Store the raw config as written, so keys the editor doesn't show are never lost. */
  setConfig(config: CardConfig): void {
    if (this._openEntities === undefined) this._openEntities = !config?.entities?.length;
    if (this._openGroups === undefined) {
      const current = STYLES[(config?.style ?? 'bar') as StyleName];
      this._openGroups = new Set<StyleGroup>(['bars', 'gauges', ...(current ? [current.group] : [])]);
    }
    // Rules already in the config always show; once shown, they stay for this editing session.
    if (hasRule(config?.include) || hasRule(config?.exclude)) this._rulesOpen = true;
    if (hasRule(config?.exclude)) this._excludeOpen = true;
    this._config = config;
  }

  connectedCallback(): void {
    super.connectedCallback();
    void loadHaComponents();
  }

  private _label = (key: string): string => localize(this.hass, key);

  private _computeLabel = (schema: { name: string }): string => localize(this.hass, `editor_${schema.name}`);

  private _computeHelper = (schema: { name: string }): string | undefined =>
    computeHelper(this.hass, `editor_${schema.name}`);

  private _commit(config: CardConfig): void {
    this._config = config;
    fireConfigChanged(this, config);
  }

  private _formChanged(fields: FieldBinding[], ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this._config) return;
    const value = (ev.detail?.value ?? {}) as Record<string, unknown>;
    this._commit(applyFormData(this._config, fields, value));
  }

  private _form(section: string, schema: unknown[], fields: FieldBinding[]): TemplateResult {
    return html`<ha-form
      data-section=${section}
      .hass=${this.hass}
      .data=${formData(this._config!, fields)}
      .schema=${schema}
      .computeLabel=${this._computeLabel}
      .computeHelper=${this._computeHelper}
      @value-changed=${(ev: CustomEvent) => this._formChanged(fields, ev)}
    ></ha-form>`;
  }

  private _panel(key: string, content: unknown, summary?: string): TemplateResult {
    return html`<ha-expansion-panel
      data-panel=${key}
      .header=${this._label(`editor_section_${key}`)}
      .secondary=${summary ?? ''}
      .expanded=${key === 'entities' && this._openEntities === true}
      outlined
    >
      <div class="panel section-${key}">${content}</div>
    </ha-expansion-panel>`;
  }

  /** One line under a section's name saying what it's set to, so a closed section still tells. */
  private _summary(key: 'entities' | 'style' | 'limits' | 'colours'): string | undefined {
    const config = this._config;
    if (!config) return undefined;
    switch (key) {
      case 'entities': {
        const count = config.entities?.length ?? 0;
        const rules = config.include ? ` · ${this._label('editor_summary_matching')}` : '';
        if (count === 0 && !rules) return this._label('editor_summary_no_entities');
        const text =
          count === 1
            ? this._label('editor_summary_entity_one')
            : localize(this.hass, 'editor_summary_entities', { count });
        return `${text}${rules}`;
      }
      case 'style':
        return this._label(`editor_style_${config.style ?? 'bar'}`);
      case 'limits': {
        const show = (key: 'min' | 'max' | 'target', fallback: string) => {
          const value = config[key] as Limit | undefined;
          return limitMode(value) === 'default' ? fallback : String(value);
        };
        const range = localize(this.hass, 'editor_summary_limits', { min: show('min', '0'), max: show('max', '100') });
        const target = show('target', '');
        const text = target ? `${range} · ${localize(this.hass, 'editor_summary_target', { target })}` : range;
        return this._limitsFromClass() ? `${text} · ${this._label('editor_summary_from_class')}` : text;
      }
      case 'colours': {
        const bands = config.severity as Band[] | undefined;
        const defaults = this._bandsFromClass();
        if (defaults) {
          return `${this._label(`editor_preset_${defaults.deviceClass}`)} · ${this._label('editor_summary_from_class')}`;
        }
        const preset = presetFor(bands);
        if (preset === 'none') return this._label('editor_summary_no_bands');
        if (preset === 'custom') {
          const count = bands?.length ?? 0;
          return count === 1
            ? this._label('editor_summary_band_one')
            : localize(this.hass, 'editor_summary_bands', { count });
        }
        return this._label(`editor_preset_${preset}`);
      }
    }
  }

  /** The device-class defaults for the card's entities, if any suit them (see class-defaults.ts). */
  private _classDefaults(): ClassDefaults | undefined {
    const config = this._config;
    return config ? classDefaults(this.hass, config.entities, config.unit as string | undefined) : undefined;
  }

  /** The defaults, when the card's min and max are still the ones they filled in. */
  private _limitsFromClass(): ClassDefaults | undefined {
    const defaults = this._classDefaults();
    return defaults && this._config?.min === defaults.min && this._config?.max === defaults.max ? defaults : undefined;
  }

  /** The defaults, when the card's bands are still the ones they filled in. */
  private _bandsFromClass(): ClassDefaults | undefined {
    const defaults = this._classDefaults();
    return defaults && deepEqual(this._config?.severity, defaults.severity) ? defaults : undefined;
  }

  /**
   * A new entity on a card that leaves min, max and bands to the card fills all three in for its
   * kind of sensor (a temperature gets 10–30 °C and the Temperature bands), so the first chart
   * already suits it. Only the editor does this: a card's YAML draws as written.
   */
  private _entitiesChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this._config) return;
    const ids = (list: CardConfig['entities']) =>
      (list ?? []).map((item) => (typeof item === 'string' ? item : item?.entity));
    const before = new Set(ids(this._config.entities));
    let next = setOption(this._config, ['entities'], ev.detail?.value);
    if (ids(next.entities).some((id) => id && !before.has(id))) next = withClassDefaults(next, this.hass);
    this._commit(next);
  }

  /** Commit a sub-editor's `value-changed` to `path`, keeping it from reaching HA's dialog. */
  private _subChanged(path: string[], ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this._config) return;
    this._commit(setOption(this._config, path, ev.detail?.value));
  }

  /** The current chart style's per-entity options, if it has any. */
  private _chartFields() {
    const module = STYLES[(this._config?.style ?? 'bar') as StyleName];
    return module && isChart(module) && this._config ? module.entityFields?.(this.hass, this._config) : undefined;
  }

  /** The history transforms each entity can take, on charts that draw history as numbers. */
  private _transformFields() {
    if (!this._config) return undefined;
    const style = this._config.style ?? 'bar';
    return withCostFields(
      style,
      this.hass,
      this._config,
      withRollingFields(
        this.hass,
        this._config,
        withDerivativeFields(
          style,
          this.hass,
          this._config,
          withCumulativeFields(style, this.hass, this._config, undefined),
        ),
      ),
    );
  }

  /** Entity list, pickers and per-entity overrides, then the rules that add more. */
  protected renderEntities(): unknown {
    return html`<cd-entities-editor
        .hass=${this.hass}
        .entities=${this._config?.entities ?? []}
        .unit=${this._config?.unit}
        .cardName=${this._config?.name}
        .chartFields=${this._chartFields()}
        .transformFields=${this._transformFields()}
        .conditionFields=${conditionFields(this._config?.style)}
        .numeric=${!isChart(STYLES[(this._config?.style ?? 'bar') as StyleName] ?? STYLES.bar)}
        @value-changed=${this._entitiesChanged}
      ></cd-entities-editor>
      ${this._rules()}`;
  }

  /**
   * Most cards list their entities by hand, so the rule pickers wait behind one button. Exclude
   * only has something to act on once include is shown, so it waits behind a link of its own.
   */
  private _rules(): TemplateResult {
    if (!this._rulesOpen) {
      return html`<button
          type="button"
          class="rules-add"
          data-action="add-rule"
          aria-expanded="false"
          aria-describedby="rules-add-help"
          @click=${() => this._openRules(false)}
        >
          <ha-svg-icon .path=${ICON_PLUS}></ha-svg-icon>${this._label('editor_rules_add')}
        </button>
        <p class="rules-add-help" id="rules-add-help">${this._label('editor_rules_add_help')}</p>`;
    }
    return html`${this._ruleForm('include')}
    ${
      this._excludeOpen
        ? this._ruleForm('exclude')
        : html`<button
            type="button"
            class="rules-link"
            data-action="add-exclude"
            aria-expanded="false"
            @click=${() => this._openRules(true)}
          >
            <ha-svg-icon .path=${ICON_PLUS}></ha-svg-icon>${this._label('editor_exclude_add')}
          </button>`
    }`;
  }

  /** Show the include pickers, or the exclude ones too, and move focus into what just opened. */
  private _openRules(exclude: boolean): void {
    this._rulesOpen = true;
    if (exclude) this._excludeOpen = true;
    const field = exclude ? 'exclude' : 'include';
    void this.updateComplete.then(() =>
      this.shadowRoot?.querySelector<HTMLElement>(`[data-rules="${field}"]`)?.focus(),
    );
  }

  /** ha-form data for a rule: each key as a list, since the pickers are all multiple. */
  private _ruleData(field: 'include' | 'exclude'): Record<string, string[]> {
    const rule = this._config?.[field];
    const data: Record<string, string[]> = {};
    if (!rule || typeof rule !== 'object') return data;
    for (const [key, value] of Object.entries(rule)) {
      data[`${field}_${key}`] = Array.isArray(value) ? value : [value];
    }
    return data;
  }

  private _ruleChanged(field: 'include' | 'exclude', ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this._config) return;
    const value = (ev.detail?.value ?? {}) as Record<string, unknown>;
    const before = this._ruleData(field);
    let next = this._config;
    for (const key of RULE_FIELDS[field]) {
      const name = `${field}_${key}`;
      const list = Array.isArray(value[name]) ? (value[name] as string[]) : [];
      if (deepEqual(before[name] ?? [], list)) continue;
      next = setOption(next, [field, key], list.length ? list : undefined);
    }
    if (next !== this._config) this._commit(next);
  }

  /** Include and exclude carry the same pickers, so each sits in a group named by its heading. */
  private _ruleForm(field: 'include' | 'exclude'): TemplateResult {
    return html`<div
      role="group"
      data-rules=${field}
      tabindex="-1"
      aria-labelledby="rules-${field}"
      aria-describedby="rules-${field}-help"
    >
      <div class="rules-heading" id="rules-${field}">${this._label(`editor_${field}_heading`)}</div>
      <p class="rules-help" id="rules-${field}-help">${this._label(`editor_${field}_help`)}</p>
      <ha-form
        data-section=${field}
        .hass=${this.hass}
        .data=${this._ruleData(field)}
        .schema=${ruleSchema(field, this.hass)}
        .computeLabel=${this._computeRuleLabel}
        @value-changed=${(ev: CustomEvent) => this._ruleChanged(field, ev)}
      ></ha-form>
    </div>`;
  }

  private _computeRuleLabel = (schema: { name: string }): string =>
    localize(this.hass, `editor_rule_${schema.name.slice(schema.name.indexOf('_') + 1)}`);

  /** Card-level min, max and target. */
  protected renderLimits(): unknown {
    const fields: ['min' | 'max' | 'target', string][] = [
      ['min', '0'],
      ['max', '100'],
      ['target', this._label('editor_none')],
    ];
    const fromClass = this._limitsFromClass();
    return html`${this._limitsWarning()}
    ${
      fromClass
        ? html`<p class="class-hint" data-hint="class">${this._label(`editor_class_hint_${fromClass.deviceClass}`)}</p>`
        : nothing
    }
    ${fields.map(
      ([key, defaultLabel]) =>
        html`<cd-limit-field
          data-limit=${key}
          .hass=${this.hass}
          .label=${this._label(`editor_${key}`)}
          .value=${this._config?.[key] as Limit | undefined}
          .defaultLabel=${defaultLabel}
          @value-changed=${(ev: CustomEvent) => this._subChanged([key], ev)}
        ></cd-limit-field>`,
    )}`;
  }

  /** A minimum at or above the maximum leaves nothing to fill: say so where it's set. */
  private _limitsWarning(): TemplateResult | typeof nothing {
    const number = (key: 'min' | 'max', fallback: number) => {
      const value = this._config?.[key] as Limit | undefined;
      const mode = limitMode(value);
      return mode === 'default' ? fallback : mode === 'number' ? Number(value) : undefined;
    };
    const min = number('min', 0);
    const max = number('max', 100);
    if (min === undefined || max === undefined || min < max) return nothing;
    return html`<ha-alert class="warning" data-warning="limits" alert-type="warning"
      >${localize(this.hass, 'editor_warn_min_max', { min, max })}</ha-alert
    >`;
  }

  /** The icon-colour switch, then the severity bands. */
  protected renderColours(): unknown {
    return html`${this._toggles(COLOUR_TOGGLE_FIELDS)}<cd-bands-editor
        .hass=${this.hass}
        .bands=${this._config?.severity as Band[] | undefined}
        .unit=${this._config?.unit ?? this._firstEntityUnit()}
        @value-changed=${(ev: CustomEvent) => this._subChanged(['severity'], ev)}
      ></cd-bands-editor>`;
  }

  /** The legend and card-wide bands use the first entity's unit when the card sets none:
   *  its own override, else its sensor's. */
  private _firstEntityUnit(): string | undefined {
    const first = this._config?.entities?.[0];
    if (typeof first === 'string') return sensorUnit(this.hass, first);
    return first?.unit ?? sensorUnit(this.hass, first?.entity, first?.attribute);
  }

  /** The entity the card-wide name picker previews its parts with. */
  private _firstEntityId(): string | undefined {
    const first = this._config?.entities?.[0];
    return first === undefined ? undefined : entityId(first) || undefined;
  }

  private _selectStyle(style: StyleName): void {
    if (!this._config) return;
    if (style === (this._config.style ?? 'bar')) return;
    let next = setOption(this._config, ['style'], style === 'bar' ? undefined : style);
    const notices: string[] = [];
    const name = this._label(`editor_style_${style}`);
    // `group_by` means places (floor, area…) on the hierarchy charts and times (hour, day…) on the
    // history charts: one the new style can't read is dropped rather than left to fail, and said.
    const levels = ([] as unknown[]).concat(next.group_by ?? []);
    const places = levels.length > 0 && levels.every((l) => (GROUP_LEVELS as readonly unknown[]).includes(l));
    if (levels.length > 0 && places !== HIERARCHY_STYLES.includes(style)) {
      const by = levels.map((l) => this._label(`editor_group_by_${String(l)}`)).join(', ');
      notices.push(localize(this.hass, 'editor_notice_group_by', { by, style: name }));
      next = setOption(next, ['group_by'], undefined);
    }
    // The battery grid reads best with the emptiest first, so picking it sorts lowest first
    // unless a sort is already set (YAML without one keeps the order listed, like every style).
    if (style === 'battery' && next.sort === undefined) {
      notices.push(this._label('editor_notice_sorted'));
      next = setOption(next, ['sort'], 'ascending');
    }
    this._notice = notices.length ? notices.join(' ') : undefined;
    this._focusStyle = style;
    // The chosen style's group stays open, so a style picked from the suggestions shows as chosen.
    const group = STYLES[style]?.group;
    if (group && !this._groupsOpen().has(group)) this._toggleGroup(group);
    this._commit(next);
  }

  /** The picker's styles in on-screen order, which the arrow keys walk. */
  private _styleOrder(): StyleName[] {
    return STYLE_GROUPS.flatMap((group) => STYLE_NAMES.filter((name) => STYLES[name].group === group));
  }

  /** Whether a style matches the search, by its name or what it's for (in the user's language). */
  private _matches(style: StyleName): boolean {
    const query = (this._query ?? '').trim().toLocaleLowerCase();
    if (!query) return true;
    const text = `${this._label(`editor_style_${style}`)} ${this._label(`editor_style_purpose_${style}`)}`;
    return text.toLocaleLowerCase().includes(query);
  }

  /** The open groups, starting from Bars, Gauges and the group of the chosen style. */
  private _groupsOpen(): Set<StyleGroup> {
    return this._openGroups ?? new Set<StyleGroup>(['bars', 'gauges']);
  }

  private _toggleGroup(group: StyleGroup): void {
    const open = new Set(this._groupsOpen());
    if (!open.delete(group)) open.add(group);
    this._openGroups = open;
  }

  /**
   * Arrow keys move between the styles the search leaves (one Tab stop for the whole picker),
   * opening a folded group they move into; Enter or Space picks.
   */
  private _styleKey(ev: KeyboardEvent): void {
    const order = this._styleOrder().filter((style) => this._matches(style));
    const from = order.indexOf((ev.target as HTMLElement).dataset?.style as StyleName);
    if (from < 0) return;
    const rtl = getComputedStyle(this).direction === 'rtl';
    const step: Record<string, number> = {
      ArrowDown: 1,
      ArrowUp: -1,
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
    };
    let to: number;
    if (ev.key in step) to = (from + step[ev.key] + order.length) % order.length;
    else if (ev.key === 'Home') to = 0;
    else if (ev.key === 'End') to = order.length - 1;
    else return;
    ev.preventDefault();
    const group = STYLES[order[to]].group;
    if (!this._groupsOpen().has(group)) this._toggleGroup(group);
    this._focusStyle = order[to];
    void this.updateComplete.then(() =>
      this.shadowRoot?.querySelector<HTMLElement>(`.style[data-style="${order[to]}"]`)?.focus(),
    );
  }

  /** A style's thumbnail: a chart draws its own, the value styles share one set. */
  private _picture(style: StyleName): unknown {
    const module = STYLES[style];
    return isChart(module)
      ? html`<svg class="thumbnail" viewBox="0 0 64 40" width="64" height="40" aria-hidden="true">
          ${module.thumbnail()}
        </svg>`
      : thumbnail(style);
  }

  /** Styles that suit the card's first entity, from its unit, device class and history. */
  private _suggestions(): { name: string; list: Suggestion[]; unit?: string } | undefined {
    const first = this._config?.entities?.[0];
    const entity = typeof first === 'string' ? { entity: first } : first;
    if (!this.hass || !entity?.entity || entity.attribute || entity.formula) return undefined;
    const traits = entityTraits(this.hass, entity.entity);
    const list = suggestStyles(traits).filter((s) => STYLES[s.style]);
    if (!list.length) return undefined;
    const name = entityName(entity.name, entity.entity, this.hass.states[entity.entity], this.hass);
    return { name, list, unit: entity.unit ?? (this._config?.unit as string | undefined) ?? traits?.unit };
  }

  private _reason(suggestion: Suggestion, unit: string | undefined): string {
    if (suggestion.reason === 'unit' && unit) return localize(this.hass, 'editor_suggest_unit', { unit });
    if (suggestion.reason === 'history') return this._label('editor_suggest_history');
    return this._label(`editor_style_purpose_${suggestion.style}`);
  }

  /** A short row of styles that suit the entity, so most users can pick without searching all of them. */
  private _renderSuggestions(current: StyleName): TemplateResult | typeof nothing {
    const suggested = this._suggestions();
    if (!suggested) return nothing;
    return html`<div class="suggest" role="group" aria-labelledby="suggest-heading">
        <div class="suggest-heading" id="suggest-heading">
          ${localize(this.hass, 'editor_suggested_for', { name: suggested.name })}
        </div>
        <div class="suggest-row">
          ${suggested.list.map((suggestion) => {
            const reason = this._reason(suggestion, suggested.unit);
            return html`<button
              type="button"
              class="style suggestion"
              data-suggest=${suggestion.style}
              title=${reason}
              aria-pressed=${current === suggestion.style ? 'true' : 'false'}
              @click=${() => this._selectStyle(suggestion.style)}
            >
              ${this._picture(suggestion.style)}<span>${this._label(`editor_style_${suggestion.style}`)}</span
              ><span class="reason">${reason}</span>
            </button>`;
          })}
        </div>
      </div>
      <div class="all-heading">${this._label('editor_all_styles')}</div>`;
  }

  /**
   * The style picker: what the chosen style is for, a search box, a few styles suggested for the
   * entity, then every style in groups that fold (bars, gauges, charts…) as a single radio group,
   * each thumbnail saying what it's for on hover.
   */
  protected renderStyle(): TemplateResult {
    const current = (this._config?.style ?? 'bar') as StyleName;
    const searching = (this._query ?? '').trim() !== '';
    const open = this._groupsOpen();
    const shown = (style: StyleName) => this._matches(style) && (searching || open.has(STYLES[style].group));
    const visible = this._styleOrder().filter(shown);
    const focusable =
      this._focusStyle && visible.includes(this._focusStyle)
        ? this._focusStyle
        : visible.includes(current)
          ? current
          : visible[0];
    const search = this._label('editor_style_search');
    const anyMatch = STYLE_NAMES.some((style) => this._matches(style));
    return html`<p class="style-purpose" aria-live="polite">
        <strong>${this._label(`editor_style_${current}`)}</strong> · ${this._label(`editor_style_purpose_${current}`)}
      </p>
      ${
        this._notice ? html`<ha-alert class="notice" data-notice alert-type="info">${this._notice}</ha-alert>` : nothing
      }
      <label class="style-search">
        <ha-svg-icon .path=${ICON_SEARCH}></ha-svg-icon>
        <input
          type="search"
          data-role="style-search"
          .value=${live(this._query ?? '')}
          placeholder=${search}
          aria-label=${search}
          @input=${(ev: Event) => (this._query = (ev.target as HTMLInputElement).value)}
        />
      </label>
      ${searching ? nothing : this._renderSuggestions(current)}
      ${
        anyMatch
          ? nothing
          : html`<p class="no-match" role="status">
              ${localize(this.hass, 'editor_style_no_match', { query: this._query.trim() })}
            </p>`
      }
      <div
        class="style-groups"
        role="radiogroup"
        aria-label=${this._label('editor_section_style')}
        @keydown=${this._styleKey}
      >
        ${STYLE_GROUPS.map((group) => {
          const names = STYLE_NAMES.filter((name) => STYLES[name].group === group);
          if (!names.length) return nothing;
          const matching = names.filter((name) => this._matches(name));
          const expanded = searching || open.has(group);
          const preview = names
            .slice(0, 3)
            .map((name) => this._label(`editor_style_${name}`))
            .join(', ');
          return html`<div role="group" aria-labelledby="style-group-${group}" ?hidden=${!matching.length}>
            <button
              type="button"
              class="group-toggle"
              data-toggle=${group}
              aria-expanded=${expanded ? 'true' : 'false'}
              aria-controls="styles-${group}"
              ?disabled=${searching}
              @click=${() => this._toggleGroup(group)}
            >
              <span class="style-group" id="style-group-${group}">${this._label(`editor_group_${group}`)}</span>
              <span class="group-preview" aria-hidden="true"
                >${expanded ? '' : `${preview}${names.length > 3 ? '…' : ''}`}</span
              >
              <span class="group-count">${matching.length}</span>
              <ha-svg-icon .path=${ICON_CHEVRON_DOWN}></ha-svg-icon>
            </button>
            <div class="styles" id="styles-${group}" data-group=${group} ?hidden=${!expanded}>
              ${names.map((style) => {
                const purpose = this._label(`editor_style_purpose_${style}`);
                return html`<button
                  type="button"
                  class="style"
                  role="radio"
                  data-style=${style}
                  title=${purpose}
                  aria-description=${purpose}
                  aria-checked=${current === style ? 'true' : 'false'}
                  tabindex=${focusable === style ? '0' : '-1'}
                  ?hidden=${!this._matches(style)}
                  @click=${() => this._selectStyle(style)}
                >
                  ${this._picture(style)}<span>${this._label(`editor_style_${style}`)}</span>
                </button>`;
              })}
            </div>
          </div>`;
        })}
      </div>
      ${
        GAUGE_STYLES.includes(current as StyleName)
          ? html`<p class="gauge-help">${this._label('editor_gauge_help')}</p>
              ${this._form('gauge', gaugeSchema(this.hass, current as StyleName, this._config?.center), GAUGE_FIELDS)}`
          : nothing
      }`;
  }

  /** The current chart style's own options, when it has any. */
  protected renderChart(): TemplateResult | typeof nothing {
    const module = STYLES[(this._config?.style ?? 'bar') as StyleName];
    if (!module || !isChart(module) || !module.editor || !this._config) return nothing;
    // History charts: the card's `when`, for every series without its own, in a form of its own.
    const when = cardConditionFields(this._config.style);
    return this._panel(
      'chart',
      html`${module.editor({ hass: this.hass, config: this._config, commit: (config) => this._commit(config) })}
      ${
        when
          ? html`<div role="group" aria-labelledby="when-card" aria-describedby="when-card-help">
              <div class="rules-heading" id="when-card">${this._label('editor_when_card_heading')}</div>
              <p class="rules-help" id="when-card-help">${this._label('editor_when_card_help')}</p>
              ${this._form('card-condition', when.schema, when.fields)}
            </div>`
          : nothing
      }`,
    );
  }

  protected renderDisplay(): TemplateResult {
    // Charts can carry the export menu (save a picture, copy the values or the YAML).
    const style = (this._config?.style ?? 'bar') as StyleName;
    const chart = isChart(STYLES[style] ?? STYLES.bar);
    // Only where there is a shaded fill to flatten: a sparkline has one only with its bar on.
    const gradient = GRADIENT_STYLES.includes(style) && (style !== 'sparkline' || this._config?.bar === true);
    return html`${this._toggles([
      ...DISPLAY_TOGGLE_FIELDS,
      ...(gradient ? GRADIENT_TOGGLE_FIELDS : []),
      ...(chart ? EXPORT_FIELDS : []),
    ])}
    ${this._form('display', displaySchema(this.hass, this._firstEntityId()), DISPLAY_FIELDS)}`;
  }

  /**
   * On/off options as compact label + switch rows: ha-form spaces every field 24 px apart, which
   * turns a few switches into a tall column, so only inputs go through ha-form.
   */
  private _toggles(fields: FieldBinding[]): TemplateResult {
    const data = formData(this._config!, fields);
    return html`<div class="toggles">
      ${fields.map(({ name }) => {
        const label = this._label(`editor_${name}`);
        const on = data[name] === true;
        // ha-switch isn't labelable, so it carries its own name and the text toggles it too.
        return html`<div class="toggle">
          <span @click=${() => this._toggle(fields, name, !on)}>${label}</span
          ><ha-switch
            data-name=${name}
            aria-label=${label}
            .checked=${live(on)}
            @change=${(ev: Event) => this._toggle(fields, name, (ev.target as HTMLInputElement).checked)}
          ></ha-switch>
        </div>`;
      })}
    </div>`;
  }

  private _toggle(fields: FieldBinding[], name: string, checked: boolean): void {
    if (!this._config) return;
    const data = formData(this._config, fields);
    this._commit(applyFormData(this._config, fields, { ...data, [name]: checked }));
  }

  protected renderActions(): TemplateResult {
    return this._form('actions', actionsSchema(), ACTION_FIELDS);
  }

  render() {
    if (!this._config) return nothing;
    return html`<div class="title">${this._form('title', titleSchema(), TITLE_FIELDS)}</div>
      ${this._panel('entities', this.renderEntities(), this._summary('entities'))}
      ${this._panel('style', this.renderStyle(), this._summary('style'))} ${this.renderChart()}
      ${this._panel('limits', this.renderLimits(), this._summary('limits'))}
      ${this._panel('colours', this.renderColours(), this._summary('colours'))}
      ${this._panel('display', this.renderDisplay())} ${this._panel('actions', this.renderActions())}`;
  }
}

if (!customElements.get('chartdeck-card-editor')) {
  customElements.define('chartdeck-card-editor', ChartdeckCardEditor);
}
