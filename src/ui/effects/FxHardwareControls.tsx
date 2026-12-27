import React from 'react';
import { RotaryKnob } from '../controls/RotaryKnob';
import { buildFxKnobVisualStyle, type FxVisualIdentity } from './fxVisualRegistry';

export const FxLedIndicator: React.FC<{
  on: boolean;
  onColor: string;
  glowColor?: string;
  offColor?: string;
  size?: 'xs' | 'sm' | 'md';
  title?: string;
}> = React.memo(({ on, onColor, glowColor, offColor = '#2a1818', size = 'sm', title }) => {
  const dim = size === 'xs' ? 6 : size === 'md' ? 11 : 8;
  const style: React.CSSProperties & { '--fx-led-glow'?: string } = {
    width: dim,
    height: dim,
    backgroundColor: on ? onColor : offColor,
    '--fx-led-glow': glowColor ?? onColor,
  };
  return (
    <span
      aria-hidden="true"
      data-on={on ? 'true' : 'false'}
      title={title}
      style={style}
      className="case-fx-led shrink-0"
    />
  );
});
FxLedIndicator.displayName = 'FxLedIndicator';

export const FxBypassFootswitch: React.FC<{
  active: boolean;
  identity: FxVisualIdentity;
  onToggle: () => void;
  disabled?: boolean;
  dataTestId?: string;
}> = React.memo(({ active, identity, onToggle, disabled = false, dataTestId = 'fx-editor-bypass-btn' }) => {
  const { chassis } = identity;
  const isStomp = chassis.bypassStyle === 'stomp';
  const focusStyle: React.CSSProperties & { '--fx-focus-ring'?: string; '--fx-btn-glow'?: string } = {
    '--fx-focus-ring': chassis.accent,
    '--fx-btn-glow': chassis.ledGlow,
  };

  return (
    <button
      type="button"
      data-testid={dataTestId}
      aria-pressed={active}
      disabled={disabled}
      onClick={onToggle}
      style={{
        ...focusStyle,
        backgroundColor: active ? chassis.wellBg : 'rgba(0,0,0,0.28)',
        color: active ? '#f4f6f4' : chassis.inkMuted,
        borderColor: active ? chassis.ledOn : chassis.borderColor,
      }}
      className="case-fx-pushbtn flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border-[1.5px] text-[10px] font-mono font-bold cursor-pointer whitespace-nowrap disabled:opacity-45"
    >
      {isStomp && (
        <span
          aria-hidden="true"
          className="case-fx-footswitch inline-block w-3.5 h-3.5 rounded-full border border-black/70 shrink-0"
        />
      )}
      <FxLedIndicator
        on={active}
        onColor={chassis.ledOn}
        glowColor={chassis.ledGlow}
        offColor={chassis.ledOff}
        size="sm"
      />
      <span>{active ? 'ACTIVO (ON)' : 'BYPASS (OFF)'}</span>
    </button>
  );
});
FxBypassFootswitch.displayName = 'FxBypassFootswitch';

export const FxToggleSwitch: React.FC<{
  label: string;
  checked: boolean;
  offLabel?: string;
  onLabel?: string;
  identity: FxVisualIdentity;
  disabled?: boolean;
  compact?: boolean;
  dataTestId?: string;
  optTestIdPrefix?: string;
  ariaLabel?: string;
  onChange: (nextChecked: boolean) => void;
}> = React.memo(({
  label,
  checked,
  offLabel = 'OFF',
  onLabel = 'ON',
  identity,
  disabled = false,
  compact = false,
  dataTestId,
  optTestIdPrefix,
  ariaLabel,
  onChange,
}) => {
  const { chassis } = identity;
  const focusStyle: React.CSSProperties & { '--fx-focus-ring'?: string } = {
    '--fx-focus-ring': chassis.accent,
  };

  return (
    <div
      className={`flex flex-col ${compact ? 'gap-0.5' : 'gap-1'} select-none ${
        disabled ? 'opacity-45' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span
          style={{ color: chassis.ink }}
          className={`case-fx-silkscreen font-display font-bold tracking-[0.04em] uppercase truncate ${
            compact ? 'text-[8.5px]' : 'text-[9.5px]'
          }`}
        >
          {label}
        </span>
        <FxLedIndicator
          on={checked}
          onColor={chassis.ledOn}
          glowColor={chassis.ledGlow}
          offColor={chassis.ledOff}
          size="xs"
        />
      </div>

      {optTestIdPrefix ? (
        <div
          role="group"
          aria-label={ariaLabel ?? label}
          data-testid={dataTestId}
          style={{
            backgroundColor: chassis.wellBg,
            borderColor: chassis.borderMuted,
          }}
          className="case-fx-switch-well inline-flex items-stretch rounded-[3px] border p-[2px] gap-[2px] min-w-[104px]"
        >
          {[offLabel, onLabel].map((lbl, idx) => {
            const selected = (idx === 1) === checked;
            return (
              <button
                key={idx}
                type="button"
                aria-pressed={selected}
                data-testid={`${optTestIdPrefix}-${idx}`}
                disabled={disabled}
                onClick={() => onChange(idx === 1)}
                style={{
                  ...focusStyle,
                  backgroundColor: selected ? chassis.accent : 'transparent',
                  color: selected ? chassis.accentInk : chassis.inkMuted,
                  borderColor: selected ? chassis.accent : 'transparent',
                }}
                className={`case-fx-pushbtn flex-1 rounded-[2px] border font-mono font-bold uppercase cursor-pointer truncate disabled:cursor-not-allowed ${
                  compact ? 'px-1.5 py-[1px] text-[7.5px]' : 'px-2 py-[2px] text-[8.5px]'
                }`}
              >
                {lbl}
              </button>
            );
          })}
        </div>
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={ariaLabel ?? label}
          data-testid={dataTestId}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          style={{
            ...focusStyle,
            backgroundColor: chassis.wellBg,
            borderColor: chassis.borderMuted,
          }}
          className={`case-fx-switch-btn case-fx-switch-well flex items-center gap-1.5 rounded-[3px] border cursor-pointer disabled:cursor-not-allowed ${
            compact ? 'px-1.5 py-0.5' : 'px-2 py-1'
          }`}
        >
          <span
            style={{
              color: !checked ? chassis.accent : chassis.inkMuted,
            }}
            className={`font-mono font-bold uppercase ${
              compact ? 'text-[8px]' : 'text-[9px]'
            } truncate`}
          >
            {offLabel}
          </span>

          {/* Metallic miniature toggle track & bat */}
          <span
            aria-hidden="true"
            className={`relative inline-flex items-center rounded-full border border-black/80 bg-[#121316] shrink-0 ${
              compact ? 'w-7 h-3.5' : 'w-8 h-4'
            }`}
          >
            <span
              style={{
                backgroundColor: checked ? chassis.accent : '#c9c6bf',
                transform: checked ? 'translateX(14px)' : 'translateX(2px)',
              }}
              className={`case-fx-switch-bat block rounded-full border border-black/60 ${
                compact ? 'w-2.5 h-2.5' : 'w-3 h-3'
              }`}
            />
          </span>

          <span
            style={{
              color: checked ? chassis.accent : chassis.inkMuted,
            }}
            className={`font-mono font-bold uppercase ${
              compact ? 'text-[8px]' : 'text-[9px]'
            } truncate`}
          >
            {onLabel}
          </span>
        </button>
      )}
    </div>
  );
});
FxToggleSwitch.displayName = 'FxToggleSwitch';

export const FxButtonBank: React.FC<{
  label: string;
  options: readonly string[];
  selectedIndex: number;
  identity: FxVisualIdentity;
  disabled?: boolean;
  compact?: boolean;
  optTestIdPrefix?: string;
  ariaLabel?: string;
  onSelect: (index: number) => void;
}> = React.memo(({
  label,
  options,
  selectedIndex,
  identity,
  disabled = false,
  compact = false,
  optTestIdPrefix,
  ariaLabel,
  onSelect,
}) => {
  const { chassis } = identity;
  const focusStyle: React.CSSProperties & { '--fx-focus-ring'?: string; '--fx-btn-glow'?: string } = {
    '--fx-focus-ring': chassis.accent,
    '--fx-btn-glow': chassis.ledGlow,
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel ?? label}
      className={`flex flex-col ${compact ? 'gap-0.5' : 'gap-1'} min-w-0 ${
        disabled ? 'opacity-45' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          style={{ color: chassis.ink }}
          className={`case-fx-silkscreen font-display font-bold tracking-[0.04em] uppercase truncate ${
            compact ? 'text-[8.5px]' : 'text-[9.5px]'
          }`}
        >
          {label}
        </span>
        <span
          style={{
            color: chassis.accent,
            backgroundColor: chassis.wellBg,
            borderColor: chassis.borderMuted,
          }}
          className={`font-mono font-bold border rounded-[2px] px-1 py-0 leading-tight truncate max-w-[160px] ${
            compact ? 'text-[8px]' : 'text-[9px]'
          }`}
        >
          {options[selectedIndex] ?? ''}
        </span>
      </div>

      <div className="flex flex-wrap gap-1">
        {options.map((optLabel, idx) => {
          const selected = idx === selectedIndex;
          return (
            <button
              key={`${optLabel}-${idx}`}
              type="button"
              aria-pressed={selected}
              data-testid={optTestIdPrefix ? `${optTestIdPrefix}-${idx}` : undefined}
              disabled={disabled}
              onClick={() => onSelect(idx)}
              style={{
                ...focusStyle,
                backgroundColor: selected ? chassis.accent : chassis.wellBg,
                color: selected ? chassis.accentInk : chassis.ink,
                borderColor: selected ? chassis.borderColor : chassis.borderMuted,
              }}
              className={`case-fx-pushbtn flex items-center gap-1 rounded-[3px] border font-mono font-bold cursor-pointer disabled:cursor-not-allowed ${
                compact ? 'px-1.5 py-[2px] text-[7.5px]' : 'px-1.5 py-0.5 text-[8.5px]'
              }`}
            >
              <FxLedIndicator
                on={selected}
                onColor={selected ? chassis.accentInk : chassis.ledOff}
                glowColor={selected ? 'rgba(255,255,255,0.45)' : 'transparent'}
                offColor={chassis.ledOff}
                size="xs"
              />
              <span className="truncate max-w-[130px]">{optLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
});
FxButtonBank.displayName = 'FxButtonBank';

export const FxRotarySelector: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  options: readonly string[];
  identity: FxVisualIdentity;
  paramKey?: string;
  disabled?: boolean;
  compact?: boolean;
  ariaLabel?: string;
  dataTestId?: string;
  valueTestId?: string;
  optTestIdPrefix?: string;
  onChange: (nextVal: number) => void;
  onTouchChange?: (touched: boolean) => void;
}> = React.memo(({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  options,
  identity,
  paramKey,
  disabled = false,
  compact = false,
  ariaLabel,
  dataTestId,
  valueTestId,
  optTestIdPrefix,
  onChange,
  onTouchChange,
}) => {
  const { chassis } = identity;
  const knobStyle = buildFxKnobVisualStyle(identity, paramKey);
  const activeIdx = Math.max(0, Math.min(options.length - 1, Math.round((value - min) / Math.max(1, step))));

  return (
    <div
      style={{
        backgroundColor: chassis.panelBg,
        borderColor: chassis.borderMuted,
      }}
      className={`case-fx-panel rounded-[4px] border flex ${
        compact ? 'flex-row items-center gap-2 p-1.5' : 'flex-col sm:flex-row items-center gap-3 p-2'
      } min-w-0 ${disabled ? 'opacity-45' : ''}`}
    >
      <div className="shrink-0">
        <RotaryKnob
          label={label}
          ariaLabel={ariaLabel ?? label}
          dataTestId={dataTestId}
          valueTestId={valueTestId}
          value={value}
          min={min}
          max={max}
          step={step}
          defaultValue={defaultValue}
          stepped
          stepCount={options.length}
          size={compact ? 'sm' : 'md'}
          disabled={disabled}
          valueDisplayMode="always"
          formatValue={(v) => {
            const idx = Math.max(0, Math.min(options.length - 1, Math.round((v - min) / Math.max(1, step))));
            return options[idx] ?? String(Math.round(v));
          }}
          formatEditValue={(v) => String(Math.round(v))}
          visualStyle={{
            ...knobStyle,
            capShape: 'chickenhead',
          }}
          onChange={onChange}
          onTouchChange={onTouchChange}
        />
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div
          style={{
            color: chassis.accent,
            backgroundColor: chassis.wellBg,
            borderColor: chassis.borderMuted,
          }}
          className="text-[8.5px] font-mono font-bold border rounded-[2px] px-1.5 py-[1px] truncate self-start max-w-full"
        >
          {options[activeIdx] ?? ''}
        </div>
        <div className="flex flex-wrap gap-1 content-center">
          {options.map((optLabel, idx) => {
            const selected = idx === activeIdx;
            const useCompactIndex = options.length > 6 && optLabel.length > 8;
            const chipText = useCompactIndex ? String(idx + 1) : optLabel;
            return (
              <button
                key={`${optLabel}-${idx}`}
                type="button"
                title={optLabel}
                aria-label={optLabel}
                aria-pressed={selected}
                data-testid={optTestIdPrefix ? `${optTestIdPrefix}-${idx}` : undefined}
                disabled={disabled}
                onClick={() => onChange(min + idx * step)}
                style={{
                  backgroundColor: selected ? chassis.accent : chassis.wellBg,
                  color: selected ? chassis.accentInk : chassis.ink,
                  borderColor: selected ? chassis.borderColor : chassis.borderMuted,
                }}
                className={`case-fx-pushbtn rounded-[2px] border font-mono font-bold cursor-pointer disabled:cursor-not-allowed leading-tight ${
                  useCompactIndex
                    ? 'min-w-[20px] px-1 py-[1px] text-[8px] text-center'
                    : compact
                    ? 'px-1.5 py-[1px] text-[7.5px]'
                    : 'px-1.5 py-[2px] text-[8px]'
                }`}
              >
                {chipText}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
FxRotarySelector.displayName = 'FxRotarySelector';
