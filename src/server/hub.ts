import { EventEmitter } from 'node:events';
import { cellKey, type RunCell, type RunFile } from '../shared/types.ts';

export type RunEvent =
  | { type: 'start'; run: RunFile }
  | { type: 'cell'; runId: string; cell: RunCell }
  | { type: 'end'; run: RunFile };

/**
 * In-process fan-out of live run events (runner -> SSE clients). Keeps the current grid so a client
 * that connects (or reconnects) late receives every cell already tested.
 */
export class RunHub {
  private readonly emitter = new EventEmitter();
  private run: RunFile | null = null;
  private readonly index = new Map<string, number>();

  constructor() {
    this.emitter.setMaxListeners(0);
  }

  publish(event: RunEvent): void {
    if (event.type === 'cell') {
      if (this.run?.runId !== event.runId) return;
      const i = this.index.get(cellKey(event.cell.routeId, event.cell.actorId));
      if (i === undefined) return;
      this.run.cells[i] = event.cell;
    } else {
      this.run = structuredClone(event.run);
      this.index.clear();
      this.run.cells.forEach((c, i) => this.index.set(cellKey(c.routeId, c.actorId), i));
    }
    this.emitter.emit('event', event);
  }

  /** Current grid of the live run, or null before the first `start`. */
  current(): RunFile | null {
    return this.run;
  }

  subscribe(listener: (event: RunEvent) => void): () => void {
    this.emitter.on('event', listener);
    return () => this.emitter.off('event', listener);
  }
}
