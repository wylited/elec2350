import type { Field, LoadResult, Panel, RunResult, Session } from '@didact/kernel-mips';
import { assembleDrMips, type DrMipsProgram } from './dialect';
import { Pipeline } from './pipeline';
import {
  flushCount,
  listingRows,
  memoryRows,
  registerFields,
  renderPipelineHtml,
} from './panels';

const MAX_CYCLES = 1_000_000;

function hex8(value: number): string {
  return `0x${(value >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

export class DrMipsSession implements Session {
  private program: DrMipsProgram | null = null;
  private pipeline: Pipeline | null = null;

  async load(src: string): Promise<LoadResult> {
    const result = assembleDrMips(src);
    if (!result.ok) {
      this.program = null;
      this.pipeline = null;
      return { ok: false, line: result.line, message: result.message };
    }
    this.program = result;
    this.pipeline = new Pipeline(result);
    return { ok: true, summary: `loaded · ${result.words.length} instructions` };
  }

  async run(_breakpoints?: number[]): Promise<RunResult> {
    const p = this.pipeline;
    if (p === null) return { finished: false, steps: 0, error: 'nothing is loaded' };
    if (p.finished) return { finished: true, steps: p.retired };
    const drained = p.run(MAX_CYCLES);
    return drained
      ? { finished: true, steps: p.retired }
      : {
          finished: false,
          steps: p.retired,
          error: `cycle budget of ${MAX_CYCLES.toLocaleString('en-US')} exceeded — is there an infinite loop?`,
        };
  }

  async step(): Promise<{ ran: boolean; result?: RunResult }> {
    const p = this.pipeline;
    if (p === null) {
      return { ran: false, result: { finished: false, steps: 0, error: 'nothing is loaded' } };
    }
    if (p.finished) return { ran: false, result: { finished: true, steps: p.retired } };
    p.step();
    return { ran: true, result: { finished: p.finished, steps: p.retired } };
  }

  reset(): void {
    if (this.program !== null) this.pipeline = new Pipeline(this.program);
  }

  state(): Panel[] {
    const p = this.pipeline;
    const program = this.program;
    if (p === null || program === null) return [];
    const history = p.history;
    const snap = p.snapshot;
    const previous = history.length > 1 ? history[history.length - 2] : undefined;

    const status: Field[] = [
      { key: 'cycle', value: String(snap.cycle) },
      { key: 'pc', value: hex8(snap.pc) },
      { key: 'retired', value: String(snap.retired) },
      { key: 'stalls', value: '0' },
      { key: 'flushes', value: String(flushCount(history)) },
    ];

    return [
      { kind: 'fields', id: 'pipe-status', title: 'Pipeline', fields: status },
      {
        kind: 'html',
        id: 'pipe-timing',
        title: 'Pipeline timing',
        inline: false,
        html: renderPipelineHtml(history, program),
      },
      { kind: 'fields', id: 'registers', title: 'Registers', fields: registerFields(snap, previous) },
      { kind: 'listing', id: 'listing', title: 'Program', rows: listingRows(snap, program) },
      { kind: 'hexdump', id: 'memory', title: '.data', rows: memoryRows(p.memoryWords()) },
    ];
  }

  dispose(): void {
    this.program = null;
    this.pipeline = null;
  }
}
