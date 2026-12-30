import React, { useEffect } from 'react';
import {
  getDefaultParamsForRoute,
  getProcessorDescriptor,
} from '../../dsp/effects/UniversalProcessorCatalog';
import { ProcessorRackSlotConfig } from '../../routing/UniversalRoutingTypes';
import { FxBypassFootswitch, FxLedIndicator } from '../effects/FxHardwareControls';
import { FxParameterPanel } from '../effects/FxParameterPanel';
import { TapTempoButton, tempoParam } from '../effects/TapTempo';
import { getFxVisualIdentity } from '../effects/fxVisualRegistry';

export interface ProcessorEditModalTarget {
  slotId: string;
  routeLabel: string;
  routeKind: 'insert' | 'parallel-fx';
}

interface ProcessorEditModalProps {
  open: boolean;
  slot: ProcessorRackSlotConfig | null;
  target: ProcessorEditModalTarget | null;
  onUpdateSlotParams: (
    slotId: string,
    params: Record<string, number>,
    bypassed?: boolean
  ) => void;
  onAutomationTouch?: (target: string, touched: boolean) => void;
  onClose: () => void;
}

export const ProcessorEditModal: React.FC<ProcessorEditModalProps> = React.memo(({
  open,
  slot,
  target,
  onUpdateSlotParams,
  onAutomationTouch,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !slot || !target) return null;

  const desc = getProcessorDescriptor(slot.processorType);
  const identity = getFxVisualIdentity(slot.processorType);
  const { chassis } = identity;

  const handleToggleBypass = () => {
    const bypassTarget = `fx:${slot.id}:bypass`;
    onAutomationTouch?.(bypassTarget, true);
    onUpdateSlotParams(slot.id, {}, !slot.bypassed);
    onAutomationTouch?.(bypassTarget, false);
  };

  return (
    <div
      style={{ backgroundColor: 'var(--case-modal-backdrop)' }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Editar efecto ${desc.name}`}
        data-testid="processor-edit-modal"
        data-fx-identity={identity.type}
        data-finish={chassis.finish}
        style={{
          borderColor: chassis.borderColor,
          backgroundColor: chassis.chassisBg,
          color: chassis.ink,
        }}
        className="case-fx-hardware case-fx-surface w-full max-w-[540px] rounded-[6px] border-[2px] overflow-hidden flex flex-col"
      >
        {/* Hardware Faceplate Header */}
        <div
          style={{
            backgroundColor: chassis.headerBg,
            borderColor: chassis.borderColor,
          }}
          className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
        >
          <div className="min-w-0 flex items-center gap-2.5">
            {chassis.showScrews && (
              <span aria-hidden="true" className="case-fx-screw hidden sm:inline-block" />
            )}
            <div className="min-w-0 flex flex-col gap-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <FxLedIndicator
                  on={!slot.bypassed}
                  onColor={chassis.ledOn}
                  glowColor={chassis.ledGlow}
                  offColor={chassis.ledOff}
                  size="sm"
                  title={slot.bypassed ? 'Bypass activo' : 'Efecto encendido'}
                />
                <span
                  style={{
                    backgroundColor: chassis.wellBg,
                    color: chassis.accent,
                    borderColor: chassis.borderMuted,
                  }}
                  className="px-1.5 py-[1px] rounded-[2px] border text-[8.5px] font-mono font-bold tracking-widest uppercase shrink-0"
                >
                  {chassis.badgeText}
                </span>
                <span
                  style={{ color: chassis.inkMuted }}
                  className="text-[9px] font-mono font-bold tracking-wider uppercase truncate"
                >
                  {target.routeLabel}
                </span>
              </div>
              <h2 className="case-fx-silkscreen text-sm font-display font-bold leading-tight truncate">
                {desc.name}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <FxBypassFootswitch
              active={!slot.bypassed}
              identity={identity}
              onToggle={handleToggleBypass}
              dataTestId="fx-editor-bypass-btn"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar editor de efecto"
              style={{
                backgroundColor: chassis.wellBg,
                color: chassis.ink,
                borderColor: chassis.borderMuted,
              }}
              className="case-fx-pushbtn px-2.5 py-1 rounded-[3px] border text-[10px] font-mono font-bold cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>

        {/* Faceplate Body */}
        <div className="p-3.5 flex flex-col gap-2.5 max-h-[76vh] overflow-y-auto">
          <div
            style={{
              backgroundColor: chassis.wellBg,
              borderColor: chassis.borderMuted,
              color: chassis.inkMuted,
            }}
            className="case-fx-well rounded-[4px] border px-2.5 py-1.5 text-[10.5px] font-mono leading-snug"
          >
            {desc.description}
          </div>

          <FxParameterPanel
            descriptor={desc}
            params={slot.params}
            routeKind={target.routeKind}
            slotId={slot.id}
            variant="modal"
            preserveModalTestIds
            onUpdateParam={(key, val) => onUpdateSlotParams(slot.id, { [key]: val })}
            onAutomationTouch={onAutomationTouch}
          />

          {tempoParam(desc.params) && (
            <div>
              <TapTempoButton
                key={slot.id}
                param={tempoParam(desc.params)!}
                style={{ backgroundColor: chassis.wellBg, color: chassis.ink, borderColor: chassis.borderMuted }}
                onValue={(value) => onUpdateSlotParams(slot.id, { [tempoParam(desc.params)!.key]: value })}
              />
            </div>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2">
              {chassis.showScrews && (
                <span aria-hidden="true" className="case-fx-screw hidden sm:inline-block" />
              )}
              <button
                type="button"
                onClick={() =>
                  onUpdateSlotParams(
                    slot.id,
                    getDefaultParamsForRoute(slot.processorType, target.routeKind)
                  )
                }
                style={{
                  backgroundColor: chassis.wellBg,
                  color: chassis.ink,
                  borderColor: chassis.borderMuted,
                }}
                className="case-fx-pushbtn px-2.5 py-1 rounded-[3px] border text-[10px] font-mono font-semibold cursor-pointer"
              >
                Restablecer parámetros
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                style={{
                  backgroundColor: chassis.accent,
                  color: chassis.accentInk,
                  borderColor: chassis.borderColor,
                }}
                className="case-fx-pushbtn px-3 py-1 rounded-[3px] border text-[10.5px] font-display font-bold cursor-pointer"
              >
                Listo
              </button>
              {chassis.showScrews && (
                <span aria-hidden="true" className="case-fx-screw hidden sm:inline-block" />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
