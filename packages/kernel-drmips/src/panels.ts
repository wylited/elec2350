// Panels for the DrMIPS pipeline kernel: the Lab 4 worksheet rows, a
// staircase occupancy view, register/listing/memory panels, and the
// `renderPipelineHtml` timing panel.

import type { Field, ListingRow } from '@didact/kernel-mips';
import type { DrMipsProgram } from './dialect';
import type { PipelineSnapshot } from './pipeline';

const REG_NAMES = [
  'zero', 'at', 'v0', 'v1', 'a0', 'a1', 'a2', 'a3',
  't0', 't1', 't2', 't3', 't4', 't5', 't6', 't7',
  's0', 's1', 's2', 's3', 's4', 's5', 's6', 's7',
  't8', 't9', 'k0', 'k1', 'gp', 'sp', 'fp', 'ra',
] as const;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hex(value: number, digits: number): string {
  return `0x${(value >>> 0).toString(16).toUpperCase().padStart(digits, '0')}`;
}

function dec(value: number): string {
  return `0d${String(value).padStart(2, '0')}`;
}

interface WorksheetRow {
  label: string;
  value: (s: PipelineSnapshot) => string;
}

/** The 27 signal rows of the Lab 4 worksheet, in sheet order. */
const WORKSHEET_ROWS: readonly WorksheetRow[] = [
  { label: 'IF/ID Input - NewPC', value: (s) => hex(s.ifIdIn.newPC, 2) },
  { label: 'IF/ID Input - Instruction', value: (s) => hex(s.ifIdIn.instruction, 8) },
  { label: 'IF/ID Output - NewPC', value: (s) => hex(s.ifIdOut.newPC, 2) },
  { label: 'IF/ID Output - Instruction', value: (s) => hex(s.ifIdOut.instruction, 8) },
  { label: 'Register - ReadReg1', value: (s) => dec(s.id.readReg1) },
  { label: 'Register - ReadData1', value: (s) => hex(s.id.readData1, 8) },
  { label: 'Register - ReadReg2', value: (s) => dec(s.id.readReg2) },
  { label: 'Register - ReadData2', value: (s) => hex(s.id.readData2, 8) },
  { label: 'Register - WriteReg', value: (s) => dec(s.id.writeReg) },
  { label: 'Register - WriteData', value: (s) => hex(s.id.writeData, 8) },
  { label: 'ID/EX Input - Rt', value: (s) => dec(s.idExIn.rt) },
  { label: 'ID/EX Input - Rd', value: (s) => dec(s.idExIn.rd) },
  { label: 'ID/EX Input - Imm', value: (s) => hex(s.idExIn.imm & 0xffff, 4) },
  { label: 'ID/EX Output - ReadData1', value: (s) => hex(s.idExOut.readData1, 8) },
  { label: 'ID/EX Output - ReadData2', value: (s) => hex(s.idExOut.readData2, 8) },
  { label: 'ID/EX Output - Imm', value: (s) => hex(s.idExOut.imm, 8) },
  { label: 'ALU - In1', value: (s) => hex(s.alu.in1, 8) },
  { label: 'ALU - In2', value: (s) => hex(s.alu.in2, 8) },
  { label: 'ALU - Result', value: (s) => hex(s.alu.result, 8) },
  { label: 'EX/MEM Input - RegBankDst', value: (s) => dec(s.exMemIn.dst) },
  { label: 'Data Memory - Address', value: (s) => hex(s.mem.address, 8) },
  { label: 'Data Memory - ReadData', value: (s) => hex(s.mem.readData, 8) },
  { label: 'MEM/WB Input - Result', value: (s) => hex(s.memWbIn.result, 8) },
  { label: 'MEM/WB Input - RegBankDst', value: (s) => dec(s.memWbIn.dst) },
  { label: 'MEM/WB Output - Result', value: (s) => hex(s.memWbOut.result, 8) },
  { label: 'MEM/WB Output - ReadData', value: (s) => hex(s.memWbOut.readData, 8) },
  { label: 'MEM/WB Output - RegBankDst', value: (s) => dec(s.memWbOut.dst) },
];

export interface TimingRow {
  label: string;
  value: string;
}

/** One snapshot's formatted 27 worksheet values. */
export function timingRows(snapshot: PipelineSnapshot): TimingRow[] {
  return WORKSHEET_ROWS.map((row) => ({ label: row.label, value: row.value(snapshot) }));
}

/** Squashed instructions so far, derived from the flush events. */
export function flushCount(history: readonly PipelineSnapshot[]): number {
  let count = 0;
  for (const snap of history) if (snap.flush) count += 3;
  return count;
}

export interface PipelineHtmlOptions {
  /** Highest cycle column to render; defaults to the latest snapshot. */
  maxCycles?: number;
}

function statusHtml(snapshot: PipelineSnapshot, flushes: number): string {
  return [
    '<div class="drmips-status">',
    `<span><b>Cycle</b> ${snapshot.cycle}</span>`,
    `<span><b>PC</b> ${hex(snapshot.pc, 8)}</span>`,
    `<span><b>Retired</b> ${snapshot.retired}</span>`,
    '<span><b>Stalls</b> 0</span>',
    `<span><b>Flushes</b> ${flushes}</span>`,
    '</div>',
  ].join('');
}

function staircaseHtml(
  program: DrMipsProgram,
  lastCycle: number,
): string {
  const stages = ['IF', 'ID', 'EX', 'MEM', 'WB'];
  const columns: number[] = [];
  for (let c = 0; c <= lastCycle; c++) columns.push(c);

  const header = `<tr><th class="drmips-instr">Instruction</th>${
    columns.map((c) => `<th>${c}</th>`).join('')
  }</tr>`;

  const rows = program.words.map((_, index) => {
    const cells = columns.map((c) => {
      const stage = stages[c - index];
      return stage === undefined
        ? '<td></td>'
        : `<td class="drmips-stage drmips-stage-${stage.toLowerCase()}">${stage}</td>`;
    }).join('');
    const source = program.sources[index] ?? program.texts[index] ?? '';
    return `<tr><th class="drmips-instr" title="${escapeHtml(source)}">`
      + `<span class="drmips-addr">${hex(index * 4, 4)}</span> `
      + escapeHtml(program.texts[index] ?? '')
      + `</th>${cells}</tr>`;
  }).join('');

  return `<table class="drmips-staircase"><thead>${header}</thead><tbody>${rows}</tbody></table>`;
}

function signalTableHtml(history: readonly PipelineSnapshot[], lastCycle: number): string {
  const header = `<tr><th class="drmips-signal">Signal</th>${
    Array.from({ length: lastCycle + 1 }, (_, c) => `<th>Cycle ${c}</th>`).join('')
  }</tr>`;
  const byCycle = new Map<number, PipelineSnapshot>();
  for (const snap of history) byCycle.set(snap.cycle, snap);
  const rows = WORKSHEET_ROWS.map((row) => {
    const cells = Array.from({ length: lastCycle + 1 }, (_, c) => {
      const snap = byCycle.get(c);
      return `<td>${snap === undefined ? '' : row.value(snap)}</td>`;
    }).join('');
    return `<tr><th class="drmips-signal">${row.label}</th>${cells}</tr>`;
  }).join('');
  return `<table class="drmips-signals"><thead>${header}</thead><tbody>${rows}</tbody></table>`;
}

/**
 * Render the static timing panel: status, staircase, and the 27 worksheet
 * rows. Only cycles up to the latest snapshot (or `maxCycles`) appear.
 * Every source-derived string is escaped; the markup contains no scripts
 * and no `on*` handlers.
 */
export function renderPipelineHtml(
  history: readonly PipelineSnapshot[],
  program: DrMipsProgram,
  options: PipelineHtmlOptions = {},
): string {
  if (history.length === 0) return '<div class="drmips-timing"></div>';
  const latest = history[history.length - 1]!;
  const lastCycle = Math.max(0, Math.min(
    options.maxCycles ?? latest.cycle,
    latest.cycle,
  ));
  return [
    '<div class="drmips-timing">',
    statusHtml(latest, flushCount(history)),
    '<h4>Pipeline occupancy</h4>',
    staircaseHtml(program, lastCycle),
    '<h4>Pipeline registers</h4>',
    signalTableHtml(history, lastCycle),
    '</div>',
  ].join('');
}

export function registerFields(
  snapshot: PipelineSnapshot,
  previous?: PipelineSnapshot,
): Field[] {
  return REG_NAMES.map((name, index) => {
    const value = snapshot.regs[index]!;
    const changed = previous !== undefined && previous.regs[index] !== value;
    return {
      key: `$${name}`,
      value: hex(value, 8),
      sub: String(value | 0),
      ...(changed ? { changed: true } : {}),
    };
  });
}

export function listingRows(
  snapshot: PipelineSnapshot,
  program: DrMipsProgram,
): ListingRow[] {
  return program.words.map((word, index) => {
    const wordHex = hex(word, 8).slice(2);
    return {
      addr: index * 4,
      bytes: `${wordHex.slice(0, 2)} ${wordHex.slice(2, 4)} ${wordHex.slice(4, 6)} ${wordHex.slice(6, 8)}`,
      text: program.texts[index] ?? '',
      line: program.lines[index],
      ...(snapshot.pc === index * 4 && snapshot.pc < program.words.length * 4
        ? { current: true }
        : {}),
    };
  });
}

export function memoryRows(
  words: readonly { addr: number; word: number }[],
): { addr: number; bytes: number[]; ascii: string }[] {
  return words.map(({ addr, word }) => {
    const value = word >>> 0;
    const bytes = [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
    return {
      addr,
      bytes,
      ascii: bytes.map((b) => (b >= 0x20 && b <= 0x7e) ? String.fromCharCode(b) : '.').join(''),
    };
  });
}
