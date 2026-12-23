export interface AudioEditHistoryEntry {
  id: string;
  label: string;
  bytes: number;
  undo: () => void;
  redo: () => void;
}

/**
 * Bounded command history for destructive tape/session operations.
 * Audio snapshots are owned by each command; the history never copies PCM itself.
 */
export class AudioEditHistory {
  private undoEntries: AudioEditHistoryEntry[] = [];
  private redoEntries: AudioEditHistoryEntry[] = [];
  private retainedBytes = 0;

  constructor(
    private readonly maxEntries = 24,
    private readonly maxBytes = 256 * 1024 * 1024
  ) {}

  public push(entry: AudioEditHistoryEntry): void {
    if (!entry.id || !entry.label || !Number.isFinite(entry.bytes) || entry.bytes < 0) return;
    this.redoEntries = [];
    this.undoEntries.push(entry);
    this.retainedBytes += entry.bytes;
    while (
      this.undoEntries.length > this.maxEntries ||
      this.retainedBytes > this.maxBytes
    ) {
      const dropped = this.undoEntries.shift();
      if (!dropped) break;
      this.retainedBytes = Math.max(0, this.retainedBytes - dropped.bytes);
    }
  }

  public undo(): string | null {
    const entry = this.undoEntries.pop();
    if (!entry) return null;
    try {
      entry.undo();
      this.redoEntries.push(entry);
      return entry.label;
    } catch (error) {
      this.undoEntries.push(entry);
      throw error;
    }
  }

  public redo(): string | null {
    const entry = this.redoEntries.pop();
    if (!entry) return null;
    try {
      entry.redo();
      this.undoEntries.push(entry);
      return entry.label;
    } catch (error) {
      this.redoEntries.push(entry);
      throw error;
    }
  }

  public canUndo(): boolean {
    return this.undoEntries.length > 0;
  }

  public canRedo(): boolean {
    return this.redoEntries.length > 0;
  }

  public getUndoLabel(): string | null {
    return this.undoEntries[this.undoEntries.length - 1]?.label ?? null;
  }

  public getRedoLabel(): string | null {
    return this.redoEntries[this.redoEntries.length - 1]?.label ?? null;
  }

  public clear(): void {
    this.undoEntries = [];
    this.redoEntries = [];
    this.retainedBytes = 0;
  }

  public getStats(): { undoCount: number; redoCount: number; retainedBytes: number } {
    return {
      undoCount: this.undoEntries.length,
      redoCount: this.redoEntries.length,
      retainedBytes: this.retainedBytes,
    };
  }
}
