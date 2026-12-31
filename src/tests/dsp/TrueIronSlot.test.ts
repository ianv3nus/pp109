import { describe, expect, it } from 'vitest';
import '../../dsp/effects/UniversalProcessorCatalog';
import { universalProcessorRegistry } from '../../dsp/effects/ProcessorRegistry';
import { isEffectOfferedInSlot, slotMenuItems, CHANNEL_SLOT_EFFECTS } from '../../dsp/effects/teac144SlotMenu';

describe('True Iron en los menús del TEAC 144', () => {
  it('se ofrece en los canales y en los inserts del master', () => {
    expect(isEffectOfferedInSlot('slot-ch1-access', 'line-transformer')).toBe(true);
    expect(isEffectOfferedInSlot('slot-master-1', 'line-transformer')).toBe(true);
    expect(slotMenuItems(CHANNEL_SLOT_EFFECTS, 'channel')).toContainEqual({ type: 'line-transformer', name: 'True Iron' });
  });

  it('procesa audio y el drive cambia el sonido', () => {
    const run = (crushDb: number) => {
      const fx = universalProcessorRegistry.create('line-transformer', 48000, { crushDb });
      return Array.from({ length: 4800 }, (_, i) => fx.processMono!(0.4 * Math.sin((2 * Math.PI * 100 * i) / 48000)));
    };
    const soft = run(0);
    const hard = run(24);
    expect(Math.max(...soft.map(Math.abs))).toBeGreaterThan(0.1);
    expect(hard.every(Number.isFinite)).toBe(true);
    expect(soft.reduce((sum, v, i) => sum + Math.abs(v - hard[i]), 0)).toBeGreaterThan(10);
  });
});
