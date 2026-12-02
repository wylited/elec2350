// DrMIPS-dialect assembler for the Lab 4 instruction subset.
//
// DrMIPS differs from the SPIM/MARS dialect used by @didact/kernel-mips:
// both text and data start at address 0, branches take a pc-relative word
// offset, and words are byte addressed. The upstream assembler is therefore
// deliberately not reused; this is a small, exact encoder for the one
// pipeline slice we ship.
//
// Supported mnemonics: nop, add, sub, and, or, nor, slt, addi, beq, bne,
// lw, sw. Directives: .text, .data, .word, .globl/.global. `syscall` is
// rejected with a source-mapped error as required by the contract.

export interface DrMipsProgram {
  /** Encoded .text words, in program order. */
  words: number[];
  /** Byte address of each word (0, 4, 8, …). */
  addresses: number[];
  /** 1-based source line of each text word. */
  lines: number[];
  /** Mnemonic + operands as written (labels and comments stripped). */
  texts: string[];
  /** The complete trimmed source line, including labels/comments. */
  sources: string[];
  /** .data words, starting at byte address 0. */
  data: number[];
  /** 1-based source line of each data word. */
  dataLines: number[];
}

export type AssembleResult =
  | ({ ok: true } & DrMipsProgram)
  | { ok: false; line?: number; message: string };

const REGS: Readonly<Record<string, number>> = {
  zero: 0, at: 1, v0: 2, v1: 3,
  a0: 4, a1: 5, a2: 6, a3: 7,
  t0: 8, t1: 9, t2: 10, t3: 11, t4: 12, t5: 13, t6: 14, t7: 15,
  s0: 16, s1: 17, s2: 18, s3: 19, s4: 20, s5: 21, s6: 22, s7: 23,
  t8: 24, t9: 25, k0: 26, k1: 27, gp: 28, sp: 29, fp: 30, ra: 31,
};

interface TextItem {
  line: number;
  raw: string;
  body: string;
}

interface DataItem {
  line: number;
  values: string[];
}

interface Label {
  section: 'text' | 'data';
  index: number;
}

function fail(line: number | undefined, message: string): AssembleResult {
  return line === undefined ? { ok: false, message } : { ok: false, line, message };
}

function parseNumber(text: string): number | null {
  const token = text.trim();
  if (/^[+-]?0x[0-9a-f]+$/i.test(token)) {
    const sign = token.startsWith('-') ? -1 : 1;
    const digits = token.replace(/^[+-]/, '');
    return sign * Number.parseInt(digits, 16);
  }
  if (/^[+-]?\d+$/.test(token)) return Number.parseInt(token, 10);
  return null;
}

function parseRegister(text: string, _line: number): number {
  let token = text.trim();
  if (!token.startsWith('$')) {
    throw new Error(`expected a register, got '${token}'`);
  }
  token = token.slice(1).toLowerCase();
  if (/^\d+$/.test(token)) {
    const n = Number.parseInt(token, 10);
    if (n >= 0 && n < 32) return n;
  } else if (REGS[token] !== undefined) {
    return REGS[token];
  }
  throw new Error(`unknown register '${text.trim()}'`);
}

function rWord(rs: number, rt: number, rd: number, funct: number): number {
  return (((rs << 21) | (rt << 16) | (rd << 11) | funct) >>> 0);
}

function iWord(op: number, rs: number, rt: number, imm: number): number {
  return (((op << 26) | (rs << 21) | (rt << 16) | (imm & 0xffff)) >>> 0);
}

function parseMemoryOperand(text: string, line: number): { base: number; offset: number } {
  const m = /^(.+?)\(\s*([^)]+)\s*\)$/.exec(text.trim());
  if (!m) throw new Error(`expected offset(base), got '${text.trim()}'`);
  const offset = parseNumber(m[1]!);
  if (offset === null) throw new Error(`bad memory offset '${m[1]!.trim()}'`);
  const base = parseRegister(m[2]!, line);
  return { base, offset };
}

function splitOperands(rest: string): string[] {
  if (rest.trim() === '') return [];
  return rest.split(',').map((s) => s.trim());
}

/** Assemble a DrMIPS-dialect source block. */
export function assembleDrMips(src: string): AssembleResult {
  const text: TextItem[] = [];
  const dataItems: DataItem[] = [];
  const labels = new Map<string, Label>();
  const sourceLines = src.split(/\r?\n/);
  let section: 'text' | 'data' = 'text';
  let textCount = 0;
  let dataCount = 0;
  let currentLine: number | undefined;

  try {
    for (let i = 0; i < sourceLines.length; i++) {
      const line = i + 1;
      currentLine = line;
      const raw = sourceLines[i]!;
      let body = raw.replace(/#.*$/, '').trim();
      if (body === '') continue;

      // One or more `label:` prefixes share this line's statement.
      while (true) {
        const m = /^([A-Za-z_.$][A-Za-z0-9_.$]*):\s*(.*)$/.exec(body);
        if (!m) break;
        const name = m[1]!;
        if (labels.has(name)) throw new Error(`duplicate label '${name}'`);
        labels.set(name, { section, index: section === 'text' ? textCount : dataCount });
        body = m[2]!.trim();
      }
      if (body === '') continue;

      if (/^\.text\b/i.test(body)) {
        if (!/^\.text$/i.test(body)) throw new Error('unexpected text after .text');
        section = 'text';
        continue;
      }
      if (/^\.data\b/i.test(body)) {
        if (!/^\.data$/i.test(body)) throw new Error('unexpected text after .data');
        section = 'data';
        continue;
      }
      if (/^\.(globl|global)\b/i.test(body)) continue;
      if (/^\.word\b/i.test(body)) {
        const args = body.replace(/^\.word\b/i, '').trim();
        if (args === '') throw new Error('.word needs at least one value');
        const values = args.split(',').map((s) => s.trim()).filter((s) => s !== '');
        for (const value of values) {
          if (parseNumber(value) === null) throw new Error(`bad .word value '${value}'`);
        }
        dataItems.push({ line, values });
        dataCount += values.length;
        continue;
      }
      if (/^\./.test(body)) {
        throw new Error(`unsupported directive '${body.split(/\s+/)[0]!}'`);
      }
      if (section === 'data') {
        throw new Error(`instructions are not allowed in .data ('${body}')`);
      }

      text.push({ line, raw: raw.trim(), body });
      textCount++;
    }

    const words: number[] = [];
    const addresses: number[] = [];
    const lines: number[] = [];
    const texts: string[] = [];
    const sources: string[] = [];

    for (let index = 0; index < text.length; index++) {
      const item = text[index]!;
      currentLine = item.line;
      const m = /^([A-Za-z][A-Za-z0-9]*)\s*(.*)$/.exec(item.body);
      if (!m) throw new Error(`cannot parse '${item.body}'`);
      const mnemonic = m[1]!.toLowerCase();
      const operands = splitOperands(m[2]!);
      let word: number;

      if (mnemonic === 'syscall') {
        return fail(item.line, 'syscall is not supported by the DrMIPS pipeline kernel');
      }
      if (mnemonic === 'nop') {
        if (operands.length !== 0) throw new Error('nop takes no operands');
        word = 0;
      } else if (['add', 'sub', 'and', 'or', 'nor', 'slt'].includes(mnemonic)) {
        if (operands.length !== 3) throw new Error(`${mnemonic} needs rd,rs,rt`);
        const rd = parseRegister(operands[0]!, item.line);
        const rs = parseRegister(operands[1]!, item.line);
        const rt = parseRegister(operands[2]!, item.line);
        const funct = { add: 0x20, sub: 0x22, and: 0x24, or: 0x25, nor: 0x27, slt: 0x2a }[mnemonic]!;
        word = rWord(rs, rt, rd, funct);
      } else if (mnemonic === 'addi') {
        if (operands.length !== 3) throw new Error('addi needs rt,rs,imm');
        const rt = parseRegister(operands[0]!, item.line);
        const rs = parseRegister(operands[1]!, item.line);
        const imm = parseNumber(operands[2]!);
        if (imm === null) throw new Error(`bad immediate '${operands[2]!.trim()}'`);
        word = iWord(0x08, rs, rt, imm);
      } else if (mnemonic === 'lw' || mnemonic === 'sw') {
        if (operands.length !== 2) throw new Error(`${mnemonic} needs rt,offset(base)`);
        const rt = parseRegister(operands[0]!, item.line);
        const mem = parseMemoryOperand(operands[1]!, item.line);
        word = iWord(mnemonic === 'lw' ? 0x23 : 0x2b, mem.base, rt, mem.offset);
      } else if (mnemonic === 'beq' || mnemonic === 'bne') {
        if (operands.length !== 3) throw new Error(`${mnemonic} needs rs,rt,target`);
        const rs = parseRegister(operands[0]!, item.line);
        const rt = parseRegister(operands[1]!, item.line);
        const targetText = operands[2]!.trim();
        let imm: number;
        const label = labels.get(targetText);
        if (label !== undefined) {
          if (label.section !== 'text') throw new Error(`branch target '${targetText}' is not in .text`);
          imm = label.index - (index + 1);
        } else {
          const numeric = parseNumber(targetText);
          if (numeric === null) throw new Error(`unknown branch target '${targetText}'`);
          // DrMIPS dialect: a numeric branch operand is already a word offset.
          imm = numeric;
        }
        if (imm < -32768 || imm > 32767) throw new Error(`branch target out of range (${imm} words)`);
        word = iWord(mnemonic === 'beq' ? 0x04 : 0x05, rs, rt, imm);
      } else {
        throw new Error(`unsupported instruction '${mnemonic}'`);
      }

      words.push(word >>> 0);
      addresses.push(index * 4);
      lines.push(item.line);
      texts.push(item.body);
      sources.push(item.raw);
    }

    const data: number[] = [];
    const dataLines: number[] = [];
    for (const item of dataItems) {
      currentLine = item.line;
      for (const value of item.values) {
        const n = parseNumber(value);
        if (n === null) throw new Error(`bad .word value '${value}'`);
        data.push(n >>> 0);
        dataLines.push(item.line);
      }
    }

    return { ok: true, words, addresses, lines, texts, sources, data, dataLines };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail(currentLine, message);
  }
}
