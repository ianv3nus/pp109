import type { MachineId } from '../../machines/Machine';
import type { PerformanceProfileId } from '../PerformanceProfile';
import { WorkletInboundMessage, WorkletProcessorCore } from '../WorkletProcessorCore';
import { collectTransferableBuffersFromMessage } from '../workletTransfer';

// Minimal AudioWorkletProcessor global declarations for TypeScript compilation
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  process(
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>
  ): boolean;
}
declare function registerProcessor(name: string, processorCtor: typeof AudioWorkletProcessor): void;
declare const sampleRate: number;

/**
 * Real-time AudioWorkletProcessor executing WorkletProcessorCore (and Tascam244DspKernel)
 * directly on the dedicated Web Audio rendering thread.
 * Queries actual output block size dynamically (never assumes 128 samples).
 */
class Tascam244WorkletProcessor extends AudioWorkletProcessor {
  private readonly core: WorkletProcessorCore;

  constructor(options?: {
    processorOptions?: {
      machineId?: MachineId;
      initialLengthMeters?: number;
      projectSampleRate?: number;
      performanceProfile?: PerformanceProfileId;
      performanceInstrumentationEnabled?: boolean;
    };
  }) {
    super();
    const procOpts = options?.processorOptions;
    this.core = new WorkletProcessorCore(
      sampleRate,
      (outbound) => {
        const transfers = collectTransferableBuffersFromMessage(outbound);
        if (transfers.length > 0) {
          this.port.postMessage(outbound, transfers);
        } else {
          this.port.postMessage(outbound);
        }
      },
      procOpts?.initialLengthMeters,
      procOpts?.machineId,
      {
        projectSampleRate: procOpts?.projectSampleRate,
        performanceProfile: procOpts?.performanceProfile,
        performanceInstrumentationEnabled: procOpts?.performanceInstrumentationEnabled,
      }
    );

    this.port.onmessage = (ev: MessageEvent<WorkletInboundMessage>) => {
      this.core.handleMessage(ev.data);
    };
  }

  public process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const outBus = outputs[0];
    if (!outBus || outBus.length < 2) {
      return !this.core.isDisposed();
    }

    // Query actual runtime block size rather than assuming 128 samples (Spec 18)
    const blockSize = outBus[0].length;
    const inBus = inputs[0] ?? [];

    return this.core.process(inBus, outBus[0], outBus[1], blockSize);
  }
}

registerProcessor('tascam-244-processor', Tascam244WorkletProcessor);
