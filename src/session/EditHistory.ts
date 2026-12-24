/**
 * In-memory command history for reversible session edits.
 *
 * This deliberately stores no files and performs no persistence. Commands must
 * capture the exact before/after state needed by their undo/redo callbacks.
 * Audio/tape commands should only be registered after their complete tape and
 * session state can be restored atomically.
 */
export interface EditCommand {
  readonly label: string;
  undo(): void;
  redo(): void;
}

export interface EditHistoryState {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}

export class EditHistory {
  private readonly undoCommands: EditCommand[] = [];
  private readonly redoCommands: EditCommand[] = [];

  constructor(private readonly limit = 100) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError('Edit history limit must be a positive integer.');
    }
  }

  /**
   * Register a command that has already been applied successfully.
   * A new edit invalidates the redo branch.
   */
  pushApplied(command: EditCommand): void {
    this.undoCommands.push(command);
    if (this.undoCommands.length > this.limit) this.undoCommands.shift();
    this.redoCommands.length = 0;
  }

  undo(): boolean {
    const command = this.undoCommands[this.undoCommands.length - 1];
    if (!command) return false;
    command.undo();
    this.undoCommands.pop();
    this.redoCommands.push(command);
    return true;
  }

  redo(): boolean {
    const command = this.redoCommands[this.redoCommands.length - 1];
    if (!command) return false;
    command.redo();
    this.redoCommands.pop();
    this.undoCommands.push(command);
    return true;
  }

  clear(): void {
    this.undoCommands.length = 0;
    this.redoCommands.length = 0;
  }

  getState(): EditHistoryState {
    const undo = this.undoCommands[this.undoCommands.length - 1];
    const redo = this.redoCommands[this.redoCommands.length - 1];
    return {
      canUndo: Boolean(undo),
      canRedo: Boolean(redo),
      undoLabel: undo?.label ?? null,
      redoLabel: redo?.label ?? null,
    };
  }
}
