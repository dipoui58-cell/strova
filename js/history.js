// Undo/redo as a list of command objects: { label, undo(), redo(), bytes }.
// Paint strokes store only the changed rectangle (before + after pixels),
// so 100 steps fit comfortably in memory. Version snapshots can hook `onChange`.

export class History {
  constructor({ limit = 100, maxBytes = 768 * 1024 * 1024 } = {}) {
    this.limit = limit; this.maxBytes = maxBytes;
    this.stack = []; this.index = 0; this.onChange = () => {};
  }

  push(cmd) {
    this.stack.length = this.index; // drop redo branch
    this.stack.push(cmd); this.index++;
    let bytes = this.stack.reduce((s, c) => s + (c.bytes || 0), 0);
    while (this.stack.length > this.limit || (bytes > this.maxBytes && this.stack.length > 1)) {
      bytes -= this.stack.shift().bytes || 0; this.index--;
    }
    this.onChange();
  }

  get canUndo() { return this.index > 0; }
  get canRedo() { return this.index < this.stack.length; }

  undo() { if (!this.canUndo) return false; this.stack[--this.index].undo(); this.onChange(); return true; }
  redo() { if (!this.canRedo) return false; this.stack[this.index++].redo(); this.onChange(); return true; }
  clear() { this.stack = []; this.index = 0; this.onChange(); }
}
