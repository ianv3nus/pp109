import React from 'react';
import type {
  ProcessorParamSpec,
  UniversalProcessorDescriptor,
} from '../../dsp/effects/ProcessorRegistry';
import {
  parseBasicNumericInput,
  parsePercentToUnit,
} from '../controls/InlineNumericValue';
import { LinearFader } from '../controls/LinearFader';
import { RotaryKnob } from '../controls/RotaryKnob';
import {
  FxButtonBank,
  FxRotarySelector,
  FxToggleSwitch,
} from './FxHardwareControls';
import {
  buildFxFaderVisualStyle,
  buildFxKnobVisualStyle,
  formatFxParamValue,
  getEffectiveParamValueLabels,
  getFxVisualIdentity,
  resolveFxParamControlKind,
  type FxVisualIdentity,
} from './fxVisualRegistry';

export interface FxParameterPanelProps {
  descriptor: UniversalProcessorDescriptor;
  params: Record<string, number>;
  routeKind: 'insert' | 'parallel-fx';
  slotId?: string;
  disabled?: boolean;
  variant?: 'modal' | 'compact';
  showMixSection?: boolean;
  onUpdateParam: (key: string, value: number) => void;
  onAutomationTouch?: (target: string, touched: boolean) => void;
  /** Keep fx-editor-* test IDs for ProcessorEditModal compatibility */
  preserveModalTestIds?: boolean;
}

export const FxParameterPanel: React.FC<FxParameterPanelProps> = React.memo(({
  descriptor,
  params,
  routeKind,
  slotId,
  disabled = false,
  variant = 'modal',
  showMixSection = true,
  onUpdateParam,
  onAutomationTouch,
  preserveModalTestIds = false,
}) => {
  const identity = getFxVisualIdentity(descriptor.type);
  const { chassis } = identity;
  const isCompact = variant === 'compact';

  const touchTarget = (key: string) => (slotId ? `fx:${slotId}:${key}` : null);
  const handleTouch = (key: string, touched: boolean) => {
    const target = touchTarget(key);
    if (target) onAutomationTouch?.(target, touched);
  };

  const mixSpec = descriptor.params.find((p) => p.key === 'mix');
  const specificSpecs = descriptor.params.filter((p) => p.key !== 'mix');

  const discreteSpecs: ProcessorParamSpec[] = [];
  const faderVerticalSpecs: ProcessorParamSpec[] = [];
  const faderHorizontalSpecs: ProcessorParamSpec[] = [];
  const knobSpecs: ProcessorParamSpec[] = [];

  for (const spec of specificSpecs) {
    const kind = resolveFxParamControlKind(spec, identity, routeKind);
    if (kind === 'toggle' || kind === 'button-bank' || kind === 'rotary-selector') {
      discreteSpecs.push(spec);
    } else if (kind === 'fader-vertical') {
      faderVerticalSpecs.push(spec);
    } else if (kind === 'fader') {
      faderHorizontalSpecs.push(spec);
    } else {
      knobSpecs.push(spec);
    }
  }

  const mixVal = mixSpec
    ? (params.mix ?? (routeKind === 'parallel-fx' ? 1 : mixSpec.defaultValue))
    : 1;
  const wetPct = Math.round(mixVal * 100);
  const dryPct = Math.max(0, 100 - wetPct);

  const faderStyle = buildFxFaderVisualStyle(identity);
  const verticalFaderStyle = buildFxFaderVisualStyle(identity, isCompact ? 80 : 104);

  const renderSingleParam = (spec: ProcessorParamSpec) => {
    const rawVal = typeof params[spec.key] === 'number' ? params[spec.key] : spec.defaultValue;
    const labels = getEffectiveParamValueLabels(spec, identity);
    const kind = resolveFxParamControlKind(spec, identity, routeKind);
    const isPct = spec.unit === '%' && spec.max <= 1;
    const decimals = Number.isInteger(spec.step) ? 0 : spec.step < 0.05 ? 2 : 1;
    const optPrefix = preserveModalTestIds ? `fx-editor-param-${spec.key}-opt` : undefined;
    const valueTestId = preserveModalTestIds ? `fx-editor-param-${spec.key}-value` : undefined;
    const formatEdit = (v: number) =>
      isPct
        ? String(Math.round(v * 100))
        : spec.unit === 'Hz'
        ? String(Math.round(v))
        : Number(v.toFixed(decimals)).toString();
    const parseEdit = isPct ? parsePercentToUnit : parseBasicNumericInput;

    if (kind === 'toggle') {
      const checked = Math.round(rawVal - spec.min) >= 1;
      return (
        <FxToggleSwitch
          key={spec.key}
          label={spec.label}
          ariaLabel={`${descriptor.name} ${spec.label}`}
          checked={checked}
          offLabel={labels?.[0] ?? 'OFF'}
          onLabel={labels?.[1] ?? 'ON'}
          identity={identity}
          disabled={disabled}
          compact={isCompact}
          optTestIdPrefix={optPrefix}
          onChange={(next) => {
            handleTouch(spec.key, true);
            onUpdateParam(spec.key, next ? spec.max : spec.min);
            handleTouch(spec.key, false);
          }}
        />
      );
    }

    if (kind === 'button-bank') {
      const count = Math.max(2, Math.round((spec.max - spec.min) / Math.max(1, spec.step)) + 1);
      const opts = labels ?? Array.from({ length: count }, (_, i) => String(spec.min + i * spec.step));
      const activeIdx = Math.max(0, Math.min(opts.length - 1, Math.round((rawVal - spec.min) / Math.max(1, spec.step))));
      return (
        <FxButtonBank
          key={spec.key}
          label={spec.label}
          ariaLabel={`${descriptor.name} ${spec.label}`}
          options={opts}
          selectedIndex={activeIdx}
          identity={identity}
          disabled={disabled}
          compact={isCompact}
          optTestIdPrefix={optPrefix}
          onSelect={(idx) => {
            handleTouch(spec.key, true);
            onUpdateParam(spec.key, spec.min + idx * spec.step);
            handleTouch(spec.key, false);
          }}
        />
      );
    }

    if (kind === 'rotary-selector') {
      const count = Math.max(2, Math.round((spec.max - spec.min) / Math.max(1, spec.step)) + 1);
      const opts = labels ?? Array.from({ length: count }, (_, i) => String(spec.min + i * spec.step));
      return (
        <div key={spec.key} className="basis-full w-full min-w-0">
          <FxRotarySelector
            label={spec.label}
            ariaLabel={`${descriptor.name} ${spec.label}`}
            value={rawVal}
            min={spec.min}
            max={spec.max}
            step={spec.step}
            defaultValue={spec.defaultValue}
            options={opts}
            identity={identity}
            paramKey={spec.key}
            disabled={disabled}
            compact={isCompact}
            valueTestId={valueTestId}
            optTestIdPrefix={optPrefix}
            onChange={(nextVal) => onUpdateParam(spec.key, nextVal)}
            onTouchChange={(touched) => handleTouch(spec.key, touched)}
          />
        </div>
      );
    }

    if (kind === 'fader-vertical') {
      return (
        <div key={spec.key} className="flex flex-col items-center min-w-[60px]">
          <LinearFader
            label={spec.label}
            ariaLabel={`${descriptor.name} ${spec.label}`}
            value={rawVal}
            min={spec.min}
            max={spec.max}
            step={spec.step}
            defaultValue={spec.defaultValue}
            disabled={disabled}
            compact={isCompact}
            orientation="vertical"
            valueTestId={valueTestId}
            formatValue={(v) => formatFxParamValue(v, spec, labels)}
            formatEditValue={formatEdit}
            parseValue={parseEdit}
            visualStyle={verticalFaderStyle}
            onChange={(nextVal) => onUpdateParam(spec.key, nextVal)}
            onTouchChange={(touched) => handleTouch(spec.key, touched)}
          />
        </div>
      );
    }

    if (kind === 'fader') {
      return (
        <LinearFader
          key={spec.key}
          label={spec.label}
          ariaLabel={`${descriptor.name} ${spec.label}`}
          value={rawVal}
          min={spec.min}
          max={spec.max}
          step={spec.step}
          defaultValue={spec.defaultValue}
          disabled={disabled}
          compact={isCompact}
          orientation="horizontal"
          valueDisplayMode="header"
          valueTestId={valueTestId}
          formatValue={(v) => formatFxParamValue(v, spec, labels)}
          formatEditValue={formatEdit}
          parseValue={parseEdit}
          visualStyle={faderStyle}
          onChange={(nextVal) => onUpdateParam(spec.key, nextVal)}
          onTouchChange={(touched) => handleTouch(spec.key, touched)}
        />
      );
    }

    const knobStyle = buildFxKnobVisualStyle(identity, spec.key);
    const isBipolar = spec.min < 0 && spec.max > 0;
    return (
      <RotaryKnob
        key={spec.key}
        label={spec.label}
        ariaLabel={`${descriptor.name} ${spec.label}`}
        value={rawVal}
        min={spec.min}
        max={spec.max}
        step={spec.step}
        defaultValue={spec.defaultValue}
        centerDetent={isBipolar}
        size={isCompact ? 'sm' : (identity.knobSize ?? 'md')}
        disabled={disabled}
        valueDisplayMode="always"
        valueTestId={valueTestId}
        formatValue={(v) => formatFxParamValue(v, spec, labels)}
        formatEditValue={formatEdit}
        parseValue={parseEdit}
        visualStyle={knobStyle}
        onChange={(nextVal) => onUpdateParam(spec.key, nextVal)}
        onTouchChange={(touched) => handleTouch(spec.key, touched)}
      />
    );
  };

  if (descriptor.params.length === 0) {
    return (
      <div
        style={{
          backgroundColor: chassis.panelBg,
          borderColor: chassis.borderMuted,
          color: chassis.inkMuted,
        }}
        className="case-fx-panel rounded-[4px] border p-2.5 text-[11px] font-mono"
      >
        Este procesador funciona en paso directo sin parámetros ajustables.
      </div>
    );
  }

  return (
    <div className={`flex flex-col ${isCompact ? 'gap-2' : 'gap-2.5'}`}>
      {/* Primary Rotary Knobs & Vertical Faders Deck */}
      {(knobSpecs.length > 0 || faderVerticalSpecs.length > 0) && (
        <div
          style={{
            backgroundColor: chassis.panelBg,
            borderColor: chassis.borderMuted,
          }}
          className={`case-fx-panel rounded-[4px] border ${isCompact ? 'p-2' : 'p-3'}`}
        >
          {!isCompact && (
            <div
              style={{ color: chassis.inkMuted }}
              className="text-[9px] font-display font-bold tracking-[0.08em] uppercase mb-2.5 flex items-center justify-between"
            >
              <span>Controles del Circuito</span>
              <span className="font-mono">{identity.familyLabel}</span>
            </div>
          )}

          <div className="flex flex-wrap items-start justify-center gap-x-4 gap-y-3">
            {faderVerticalSpecs.map(renderSingleParam)}
            {knobSpecs.map(renderSingleParam)}
          </div>
        </div>
      )}

      {/* Discrete Switches / Mode Selectors Bay */}
      {discreteSpecs.length > 0 && (
        <div
          style={{
            backgroundColor: chassis.panelBg,
            borderColor: chassis.borderMuted,
          }}
          className={`case-fx-panel rounded-[4px] border flex flex-col ${
            isCompact ? 'gap-1.5 p-2' : 'gap-2.5 p-2.5'
          }`}
        >
          {!isCompact && (
            <span
              style={{ color: chassis.inkMuted }}
              className="text-[9px] font-display font-bold tracking-[0.08em] uppercase"
            >
              Selectores e Interruptores
            </span>
          )}
          <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
            {discreteSpecs.map(renderSingleParam)}
          </div>
        </div>
      )}

      {/* Linear Horizontal Faders Bay (Levels / Balance / Cutoff / Expression) */}
      {faderHorizontalSpecs.length > 0 && (
        <div
          style={{
            backgroundColor: chassis.panelBg,
            borderColor: chassis.borderMuted,
          }}
          className={`case-fx-panel rounded-[4px] border grid grid-cols-1 ${
            faderHorizontalSpecs.length > 1 ? 'sm:grid-cols-2' : ''
          } gap-x-4 gap-y-2.5 ${isCompact ? 'p-2' : 'p-2.5'}`}
        >
          {faderHorizontalSpecs.map(renderSingleParam)}
        </div>
      )}

      {/* Dedicated WET / DRY Blend Linear Fader */}
      {showMixSection && mixSpec && (
        <div
          style={{
            backgroundColor: chassis.panelBg,
            borderColor: chassis.borderMuted,
          }}
          className={`case-fx-panel rounded-[4px] border flex flex-col gap-1.5 ${
            isCompact ? 'p-2' : 'p-2.5'
          }`}
        >
          <LinearFader
            label={
              routeKind === 'insert'
                ? `BALANCE WET / DRY (DRY ${dryPct}%)`
                : 'BALANCE WET / DRY (Bus paralelo)'
            }
            ariaLabel={`${descriptor.name} WET/DRY`}
            dataTestId={preserveModalTestIds ? 'fx-editor-wetdry-slider' : undefined}
            valueTestId={preserveModalTestIds ? 'fx-editor-wetdry-value' : undefined}
            value={mixVal}
            min={mixSpec.min}
            max={mixSpec.max}
            step={mixSpec.step}
            defaultValue={routeKind === 'parallel-fx' ? 1 : mixSpec.defaultValue}
            disabled={disabled}
            compact={isCompact}
            orientation="horizontal"
            valueDisplayMode="header"
            formatValue={() => `WET ${wetPct}%`}
            formatEditValue={(v) => String(Math.round(v * 100))}
            parseValue={parsePercentToUnit}
            visualStyle={faderStyle}
            onChange={(nextMix) => onUpdateParam('mix', nextMix)}
            onTouchChange={(touched) => handleTouch('mix', touched)}
          />
        </div>
      )}
    </div>
  );
});
FxParameterPanel.displayName = 'FxParameterPanel';

/** Generic identity-backed inline helper for compact studio modules (e.g., Stage 6 Universal Modules) */
export function buildCompactModuleIdentity(accent = '#e09a42', badge = 'MODULE'): FxVisualIdentity {
  return {
    type: 'universal-module',
    familyLabel: 'C.A.S.E. Universal Module',
    hasRealReference: false,
    chassis: {
      chassisBg: '#23262b',
      headerBg: '#17191d',
      panelBg: 'rgba(0,0,0,0.22)',
      wellBg: '#121417',
      borderColor: '#0e1012',
      borderMuted: 'rgba(255,255,255,0.14)',
      ink: '#f1efe9',
      inkMuted: '#b7b3aa',
      accent,
      accentInk: '#17130a',
      accent2: accent,
      ledOn: accent,
      ledGlow: 'rgba(224, 154, 66, 0.72)',
      ledOff: '#2e2416',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: badge,
      showScrews: false,
    },
    knob: {
      ringBg: 'rgba(0,0,0,0.52)',
      ringBorder: 'rgba(255,255,255,0.18)',
      capBg: '#1c1e22',
      capBorder: 'rgba(0,0,0,0.75)',
      capShape: 'metal',
      pointerColor: accent,
      pointerWidth: 2.5,
      tickColor: 'rgba(241, 239, 233, 0.6)',
      tickActiveColor: accent,
    },
    fader: {
      slotBg: '#0b0c0f',
      slotBorder: 'rgba(0,0,0,0.75)',
      fillColor: accent,
      capBg: '#d8d5ce',
      capBorder: 'rgba(0,0,0,0.72)',
      lineColor: accent,
      tickColor: '#b7b3aa',
    },
  };
}
