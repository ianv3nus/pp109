import { describe, expect, it } from 'vitest';
import { EditHistory } from '../../session/EditHistory';

describe('EditHistory', () => {
  it('undoes and redoes an already-applied edit', () => {
    let value = 12;
    const history = new EditHistory();
    history.pushApplied({
      label: 'Grabación Pista 1',
      undo: () => { value = 0; },
      redo: () => { value = 12; },
    });

    expect(history.undo()).toBe(true);
    expect(value).toBe(0);
    expect(history.getState()).toMatchObject({ canUndo: false, canRedo: true });

    expect(history.redo()).toBe(true);
    expect(value).toBe(12);
    expect(history.getState()).toMatchObject({ canUndo: true, canRedo: false });
  });

  it('clears the redo branch after a new edit', () => {
    let value = 0;
    const history = new EditHistory();
    history.pushApplied({
      label: 'A',
      undo: () => { value = 0; },
      redo: () => { value = 1; },
    });
    history.undo();
    history.pushApplied({
      label: 'B',
      undo: () => { value = 1; },
      redo: () => { value = 2; },
    });

    expect(history.redo()).toBe(false);
    expect(value).toBe(0);
    expect(history.getState()).toMatchObject({ canUndo: true, canRedo: false });
  });

  it('keeps only the configured number of undo commands', () => {
    let value = 0;
    const history = new EditHistory(2);
    for (let next = 1; next <= 3; next += 1) {
      const previous = value;
      value = next;
      history.pushApplied({
        label: String(next),
        undo: () => { value = previous; },
        redo: () => { value = next; },
      });
    }

    expect(history.undo()).toBe(true);
    expect(history.undo()).toBe(true);
    expect(history.undo()).toBe(false);
  });

  it('does not move a command when undo/redo callback throws', () => {
    const history = new EditHistory();
    history.pushApplied({
      label: 'Falla',
      undo: () => { throw new Error('restore failed'); },
      redo: () => undefined,
    });

    expect(() => history.undo()).toThrow('restore failed');
    expect(history.getState()).toMatchObject({ canUndo: true, canRedo: false });
  });

  it('rejects invalid history limits', () => {
    expect(() => new EditHistory(0)).toThrow(RangeError);
  });
});
