import { describe, expect, it, vi } from 'vitest';
import { AudioEditHistory } from '../../session/AudioEditHistory';

describe('AudioEditHistory', () => {
  it('undoes and redoes commands in LIFO order', () => {
    const history = new AudioEditHistory();
    let value = 0;
    history.push({
      id: 'one',
      label: 'Primer cambio',
      bytes: 4,
      undo: () => { value = 0; },
      redo: () => { value = 1; },
    });
    history.push({
      id: 'two',
      label: 'Segundo cambio',
      bytes: 4,
      undo: () => { value = 1; },
      redo: () => { value = 2; },
    });

    expect(history.undo()).toBe('Segundo cambio');
    expect(value).toBe(1);
    expect(history.undo()).toBe('Primer cambio');
    expect(value).toBe(0);
    expect(history.redo()).toBe('Primer cambio');
    expect(value).toBe(1);
    expect(history.redo()).toBe('Segundo cambio');
    expect(value).toBe(2);
  });

  it('clears redo after a new edit and reports availability', () => {
    const history = new AudioEditHistory();
    const command = (id: string) => ({
      id,
      label: id,
      bytes: 0,
      undo: vi.fn(),
      redo: vi.fn(),
    });
    history.push(command('a'));
    history.undo();
    expect(history.canRedo()).toBe(true);
    history.push(command('b'));
    expect(history.canRedo()).toBe(false);
    expect(history.canUndo()).toBe(true);
  });

  it('bounds retained history by entry count and byte budget', () => {
    const history = new AudioEditHistory(2, 10);
    const make = (id: string, bytes: number) => ({
      id,
      label: id,
      bytes,
      undo: vi.fn(),
      redo: vi.fn(),
    });
    history.push(make('a', 4));
    history.push(make('b', 4));
    history.push(make('c', 4));
    expect(history.getStats()).toEqual({
      undoCount: 2,
      redoCount: 0,
      retainedBytes: 8,
    });
  });

  it('keeps a command available if its undo callback throws', () => {
    const history = new AudioEditHistory();
    history.push({
      id: 'broken',
      label: 'Broken',
      bytes: 1,
      undo: () => { throw new Error('restore failed'); },
      redo: () => {},
    });
    expect(() => history.undo()).toThrow('restore failed');
    expect(history.canUndo()).toBe(true);
  });
});
