// Undo/redo as a list of command objects: { label, undo(), redo(), bytes }.
// Paint strokes store only the changed rectangle (before + after pixels),
// so 100 steps fit comfortably in memory. Version snapshots can hook `onChange`.

export class History {
  constructor({ limit = 100, maxBytes = 768 * 1024 * 1024 } = {}) {
    this.limit = limit; this.maxBytes = maxBytes;
    this.stack = []; this.index = 0; this.onChange = () => {};
  }

  push(cmd) {
    // Dropped commands release what they hold (GPU textures of a reshape, deleted layers): 'redo' = the
    // undone branch being discarded, 'old' = the oldest step falling off the end.
    const dropped = this.stack.splice(this.index);
    this.stack.push(cmd); this.index++;
    for (const c of dropped) this._dispose(c, 'redo');
    let bytes = this.stack.reduce((s, c) => s + (c.bytes || 0), 0);
    while (this.stack.length > this.limit || (bytes > this.maxBytes && this.stack.length > 1)) {
      const c = this.stack.shift(); bytes -= c.bytes || 0; this.index--; this._dispose(c, 'old');
    }
    this.onChange();
  }
  _dispose(c, why) { try { c.dispose?.(why, this.stack); } catch (err) { console.warn('history dispose', err); } }

  get canUndo() { return this.index > 0; }
  get canRedo() { return this.index < this.stack.length; }

  undo() { if (!this.canUndo) return false; this.stack[--this.index].undo(); this.onChange(); return true; }
  redo() { if (!this.canRedo) return false; this.stack[this.index++].redo(); this.onChange(); return true; }
  clear() { this.stack = []; this.index = 0; this.onChange(); }
  get bytes() { return this.stack.reduce((s, c) => s + (c.bytes || 0), 0); }
}
