// A real five-stage MIPS pipeline matching DrMIPS' Lab 4 timing.
//
// Cycle convention (also in the Lab 4 answer sheet): cycle 0 is the state
// right after Assemble. Cycle k is the state after k clock edges. During
// cycle k the stages hold IF k, ID k-1, EX k-2, MEM k-3 and WB k-4, and the
// pipeline-register outputs visible in cycle k were latched at the end of
// k-1. Register writes commit at the edge that ends a cycle, so a value is
// visible to ID in the next cycle.
//
// Defaults are the Lab 4 datapath: no forwarding, no hazard detection, and
// branches resolved in MEM. A taken branch flushes IF/ID, ID/EX and EX/MEM
// (three younger instructions) and redirects the PC.

import type { DrMipsProgram } from './dialect';

export interface Control {
  regDst: 0 | 1;
  aluSrc: 0 | 1;
  memToReg: 0 | 1;
  regWrite: 0 | 1;
  memRead: 0 | 1;
  memWrite: 0 | 1;
  branch: 0 | 1;
  jump: 0 | 1;
  aluOp: 0 | 1 | 2;
}

/** The control subset carried by EX/MEM. */
export interface ExControl {
  branch: 0 | 1;
  memRead: 0 | 1;
  memWrite: 0 | 1;
  memToReg: 0 | 1;
  regWrite: 0 | 1;
}

/** The control subset carried by MEM/WB. */
export interface MemControl {
  memToReg: 0 | 1;
  regWrite: 0 | 1;
}

export interface IfId {
  newPC: number;
  instruction: number;
  valid: boolean;
}

export interface IdEx {
  readData1: number;
  readData2: number;
  newPC: number;
  /** Sign-extended low 16 bits of the instruction. */
  imm: number;
  rs: number;
  rt: number;
  rd: number;
  control: Control;
  /** bne needs the inverted zero test; not part of the nine-signal table. */
  branchNotEqual: 0 | 1;
  valid: boolean;
}

export interface ExMem {
  result: number;
  readData2: number;
  zero: number;
  dst: number;
  target: number;
  control: ExControl;
  branchNotEqual: 0 | 1;
  valid: boolean;
}

export interface MemWb {
  result: number;
  readData: number;
  dst: number;
  control: MemControl;
  valid: boolean;
}

export interface AluSnapshot {
  in1: number;
  in2: number;
  result: number;
  zero: number;
  op: 0 | 1 | 2;
  forwardA: 0 | 1;
  forwardB: 0 | 1;
}

export interface IdSnapshot {
  readReg1: number;
  readReg2: number;
  readData1: number;
  readData2: number;
  writeReg: number;
  writeData: number;
}

export interface MemorySnapshot {
  address: number;
  writeData: number;
  readData: number;
  memRead: 0 | 1;
  memWrite: 0 | 1;
}

export interface PipelineSnapshot {
  cycle: number;
  pc: number;
  ifIdIn: IfId;
  ifIdOut: IfId;
  id: IdSnapshot;
  idExIn: IdEx;
  idExOut: IdEx;
  alu: AluSnapshot;
  exMemIn: ExMem;
  exMemOut: ExMem;
  mem: MemorySnapshot;
  memWbIn: MemWb;
  memWbOut: MemWb;
  /** Architectural registers visible during this cycle, before the edge. */
  regs: Uint32Array;
  retired: number;
  stall: boolean;
  flush: boolean;
  events: string[];
}

interface Decoded {
  rs: number;
  rt: number;
  rd: number;
  imm: number;
  control: Control;
  branchNotEqual: 0 | 1;
}

const NOP_CONTROL: Control = {
  regDst: 0, aluSrc: 0, memToReg: 0, regWrite: 0,
  memRead: 0, memWrite: 0, branch: 0, jump: 0, aluOp: 0,
};

const ZERO_CONTROL: Control = { ...NOP_CONTROL };

const R_CONTROL: Control = {
  regDst: 1, aluSrc: 0, memToReg: 0, regWrite: 1,
  memRead: 0, memWrite: 0, branch: 0, jump: 0, aluOp: 2,
};

const ADDI_CONTROL: Control = {
  regDst: 0, aluSrc: 1, memToReg: 0, regWrite: 1,
  memRead: 0, memWrite: 0, branch: 0, jump: 0, aluOp: 0,
};

const LW_CONTROL: Control = {
  regDst: 0, aluSrc: 1, memToReg: 1, regWrite: 1,
  memRead: 1, memWrite: 0, branch: 0, jump: 0, aluOp: 0,
};

const SW_CONTROL: Control = {
  regDst: 0, aluSrc: 1, memToReg: 0, regWrite: 0,
  memRead: 0, memWrite: 1, branch: 0, jump: 0, aluOp: 0,
};

const BRANCH_CONTROL: Control = {
  regDst: 0, aluSrc: 0, memToReg: 0, regWrite: 0,
  memRead: 0, memWrite: 0, branch: 1, jump: 0, aluOp: 1,
};

function cloneControl(c: Control): Control { return { ...c }; }

function controlFrom(c: Control): ExControl {
  return {
    branch: c.branch,
    memRead: c.memRead,
    memWrite: c.memWrite,
    memToReg: c.memToReg,
    regWrite: c.regWrite,
  };
}

function memControlFrom(c: ExControl): MemControl {
  return { memToReg: c.memToReg, regWrite: c.regWrite };
}

function zeroIfId(): IfId { return { newPC: 0, instruction: 0, valid: false }; }
function zeroIdEx(): IdEx {
  return {
    readData1: 0, readData2: 0, newPC: 0, imm: 0, rs: 0, rt: 0, rd: 0,
    control: { ...ZERO_CONTROL }, branchNotEqual: 0, valid: false,
  };
}
function zeroExMem(): ExMem {
  return {
    result: 0, readData2: 0, zero: 0, dst: 0, target: 0,
    control: { branch: 0, memRead: 0, memWrite: 0, memToReg: 0, regWrite: 0 },
    branchNotEqual: 0, valid: false,
  };
}
function zeroMemWb(): MemWb {
  return {
    result: 0, readData: 0, dst: 0,
    control: { memToReg: 0, regWrite: 0 }, valid: false,
  };
}

function decode(word: number): Decoded {
  const op = word >>> 26;
  const rs = (word >>> 21) & 31;
  const rt = (word >>> 16) & 31;
  const rd = (word >>> 11) & 31;
  const funct = word & 0x3f;
  const imm = ((word << 16) >> 16) >>> 0;

  if (word === 0) return { rs: 0, rt: 0, rd: 0, imm: 0, control: { ...NOP_CONTROL }, branchNotEqual: 0 };
  if (op === 0) {
    const known = funct === 0x20 || funct === 0x22 || funct === 0x24
      || funct === 0x25 || funct === 0x27 || funct === 0x2a;
    return {
      rs, rt, rd, imm,
      control: cloneControl(known ? R_CONTROL : NOP_CONTROL),
      branchNotEqual: 0,
    };
  }
  if (op === 0x08) return { rs, rt, rd, imm, control: cloneControl(ADDI_CONTROL), branchNotEqual: 0 };
  if (op === 0x23) return { rs, rt, rd, imm, control: cloneControl(LW_CONTROL), branchNotEqual: 0 };
  if (op === 0x2b) return { rs, rt, rd, imm, control: cloneControl(SW_CONTROL), branchNotEqual: 0 };
  if (op === 0x04) return { rs, rt, rd, imm, control: cloneControl(BRANCH_CONTROL), branchNotEqual: 0 };
  if (op === 0x05) return { rs, rt, rd, imm, control: cloneControl(BRANCH_CONTROL), branchNotEqual: 1 };
  return { rs, rt, rd, imm, control: cloneControl(NOP_CONTROL), branchNotEqual: 0 };
}

function executeAlu(op: 0 | 1 | 2, funct: number, a: number, b: number): number {
  const signedA = a | 0;
  const signedB = b | 0;
  let result: number;
  if (op === 0) result = (signedA + signedB) | 0;
  else if (op === 1) result = (signedA - signedB) | 0;
  else {
    switch (funct) {
      case 0x20: result = (signedA + signedB) | 0; break;
      case 0x22: result = (signedA - signedB) | 0; break;
      case 0x24: result = signedA & signedB; break;
      case 0x25: result = signedA | signedB; break;
      case 0x27: result = ~(signedA | signedB); break;
      case 0x2a: result = signedA < signedB ? 1 : 0; break;
      default: result = (signedA + signedB) | 0; break;
    }
  }
  return result >>> 0;
}

class DataMemory {
  private readonly words = new Map<number, number>();

  constructor(image: readonly number[]) {
    for (let i = 0; i < image.length; i++) this.words.set(i * 4, image[i]! >>> 0);
  }

  readWord(addr: number): number {
    return this.words.get(addr >>> 0) ?? 0;
  }

  writeWord(addr: number, value: number): void {
    this.words.set(addr >>> 0, value >>> 0);
  }

  entries(): { addr: number; word: number }[] {
    return [...this.words.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([addr, word]) => ({ addr, word }));
  }
}

export class Pipeline {
  readonly program: DrMipsProgram;
  readonly history: PipelineSnapshot[] = [];

  readonly regs = new Uint32Array(32);
  private readonly data: DataMemory;

  cycle = 0;
  pc = 0;
  retired = 0;
  stalls = 0;
  flushes = 0;

  private ifIdOut: IfId = zeroIfId();
  private idExOut: IdEx = zeroIdEx();
  private exMemOut: ExMem = zeroExMem();
  private memWbOut: MemWb = zeroMemWb();
  private current: PipelineSnapshot;

  constructor(program: DrMipsProgram) {
    this.program = program;
    this.data = new DataMemory(program.data);
    this.current = this.compute();
    this.history.push(this.current);
  }

  get snapshot(): PipelineSnapshot { return this.current; }

  get textEnd(): number { return this.program.words.length * 4; }

  get finished(): boolean {
    return this.cycle > 0
      && this.pc >= this.textEnd
      && !this.ifIdOut.valid
      && !this.idExOut.valid
      && !this.exMemOut.valid
      && !this.memWbOut.valid
      && !this.current.ifIdIn.valid;
  }

  memoryWords(): { addr: number; word: number }[] { return this.data.entries(); }

  /** Execute one clock edge and return the next cycle's snapshot. */
  step(): PipelineSnapshot {
    if (this.finished) return this.current;
    const snap = this.current;

    // Write-back commits at the edge ending this cycle.
    if (snap.memWbOut.valid) {
      const wb = snap.memWbOut;
      if (wb.control.regWrite === 1 && wb.dst !== 0) {
        this.regs[wb.dst] = (wb.control.memToReg === 1 ? wb.readData : wb.result) >>> 0;
      }
      this.retired++;
    }
    if (snap.exMemOut.valid && snap.exMemOut.control.memWrite === 1) {
      this.data.writeWord(snap.exMemOut.result, snap.exMemOut.readData2);
    }
    this.regs[0] = 0;

    // A taken branch was resolved in MEM during this cycle. Squash the
    // three younger instructions in IF, ID and EX, then fetch the target.
    if (snap.flush) {
      this.ifIdOut = zeroIfId();
      this.idExOut = zeroIdEx();
      this.exMemOut = zeroExMem();
      this.pc = snap.exMemOut.target;
      this.flushes += 3;
    } else {
      this.ifIdOut = snap.ifIdIn;
      this.idExOut = snap.idExIn;
      this.exMemOut = snap.exMemIn;
      this.pc = snap.ifIdIn.valid ? snap.ifIdIn.newPC : snap.pc;
    }
    this.memWbOut = snap.memWbIn;

    this.cycle++;
    this.current = this.compute();
    this.history.push(this.current);
    return this.current;
  }

  /** Run until the pipeline drains. Returns whether it reached a quiet end. */
  run(maxCycles = 1_000_000): boolean {
    let remaining = maxCycles;
    while (!this.finished && remaining-- > 0) this.step();
    return this.finished;
  }

  private compute(): PipelineSnapshot {
    const fetchValid = this.pc < this.textEnd;
    const ifIdIn: IfId = {
      newPC: (this.pc + 4) >>> 0,
      instruction: fetchValid ? this.program.words[this.pc >>> 2]! : 0,
      valid: fetchValid,
    };

    // ID reads the registers visible now; a WB in memWbOut has not committed
    // yet, which is exactly the Lab 4 stale-read behaviour.
    const decoded = this.ifIdOut.valid ? decode(this.ifIdOut.instruction) : decode(0);
    const readReg1 = this.ifIdOut.valid ? decoded.rs : 0;
    const readReg2 = this.ifIdOut.valid ? decoded.rt : 0;
    const readData1 = this.regs[readReg1]!;
    const readData2 = this.regs[readReg2]!;
    const idExIn: IdEx = {
      readData1,
      readData2,
      newPC: this.ifIdOut.newPC,
      imm: decoded.imm,
      rs: decoded.rs,
      rt: decoded.rt,
      rd: decoded.rd,
      control: decoded.control,
      branchNotEqual: decoded.branchNotEqual,
      valid: this.ifIdOut.valid,
    };

    const aluIn2 = this.idExOut.control.aluSrc === 1 ? this.idExOut.imm : this.idExOut.readData2;
    const funct = this.idExOut.imm & 0x3f;
    const aluResult = executeAlu(this.idExOut.control.aluOp, funct, this.idExOut.readData1, aluIn2);
    const alu: AluSnapshot = {
      in1: this.idExOut.readData1,
      in2: aluIn2 >>> 0,
      result: aluResult,
      zero: aluResult === 0 ? 1 : 0,
      op: this.idExOut.control.aluOp,
      forwardA: 0,
      forwardB: 0,
    };

    const exMemIn: ExMem = {
      result: aluResult,
      readData2: this.idExOut.readData2,
      zero: alu.zero,
      dst: this.idExOut.control.regDst === 1 ? this.idExOut.rd : this.idExOut.rt,
      target: (this.idExOut.newPC + (this.idExOut.imm | 0) * 4) >>> 0,
      control: controlFrom(this.idExOut.control),
      branchNotEqual: this.idExOut.branchNotEqual,
      valid: this.idExOut.valid,
    };

    const address = this.exMemOut.result >>> 0;
    const mem: MemorySnapshot = {
      address,
      writeData: this.exMemOut.readData2,
      readData: this.exMemOut.valid && this.exMemOut.control.memRead === 1
        ? this.data.readWord(address)
        : 0,
      memRead: this.exMemOut.control.memRead,
      memWrite: this.exMemOut.control.memWrite,
    };

    const memWbIn: MemWb = {
      result: this.exMemOut.result,
      readData: mem.readData,
      dst: this.exMemOut.dst,
      control: memControlFrom(this.exMemOut.control),
      valid: this.exMemOut.valid,
    };

    const branchTaken = this.exMemOut.valid
      && this.exMemOut.control.branch === 1
      && (this.exMemOut.branchNotEqual === 1 ? this.exMemOut.zero === 0 : this.exMemOut.zero === 1);

    const writeReg = this.memWbOut.valid ? this.memWbOut.dst : 0;
    const writeData = this.memWbOut.valid
      ? (this.memWbOut.control.memToReg === 1 ? this.memWbOut.readData : this.memWbOut.result)
      : 0;

    const events: string[] = [];
    if (this.memWbOut.valid && this.memWbOut.control.regWrite === 1 && this.memWbOut.dst !== 0) {
      events.push(`WB $${this.memWbOut.dst} ← 0x${(writeData >>> 0).toString(16).padStart(8, '0')}`);
    }
    if (this.exMemOut.valid && this.exMemOut.control.memWrite === 1) {
      events.push(`store 0x${(this.exMemOut.readData2 >>> 0).toString(16).padStart(8, '0')} → 0x${address.toString(16).padStart(8, '0')}`);
    }
    if (branchTaken) {
      events.push(`branch taken → PC 0x${this.exMemOut.target.toString(16).padStart(8, '0')} (flush ×3)`);
    }

    return {
      cycle: this.cycle,
      pc: this.pc,
      ifIdIn,
      ifIdOut: this.ifIdOut,
      id: {
        readReg1,
        readReg2,
        readData1,
        readData2,
        writeReg,
        writeData,
      },
      idExIn,
      idExOut: this.idExOut,
      alu,
      exMemIn,
      exMemOut: this.exMemOut,
      mem,
      memWbIn,
      memWbOut: this.memWbOut,
      regs: this.regs.slice(),
      retired: this.retired,
      stall: false,
      flush: branchTaken,
      events,
    };
  }
}
