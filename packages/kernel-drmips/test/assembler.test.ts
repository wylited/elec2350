import { describe, expect, it } from 'vitest';
import { assembleDrMips } from '../src/dialect';
import { LAB4_DATA, LAB4_SOURCE, LAB4_WORDS } from './fixtures/lab4-expected';

function assemble(src: string) {
  const result = assembleDrMips(src);
  if (!result.ok) throw new Error(`assembly failed at line ${result.line}: ${result.message}`);
  return result;
}

describe('DrMIPS dialect assembler', () => {
  it('assembles the Lab 4 program at text and data address 0', () => {
    const program = assemble(LAB4_SOURCE);
    expect(program.words).toEqual(LAB4_WORDS);
    expect(program.addresses).toEqual([0, 4, 8, 12, 16, 20, 24, 28, 32, 36]);
    expect(program.words[0]).toBe(0x8C0A0008);
    expect(program.data).toEqual(LAB4_DATA);
    expect(program.lines[0]).toBe(3);
    expect(program.lines[9]).toBe(12);
  });

  it('uses word offsets for branches', () => {
    const program = assemble(`
.text
        beq     $t0,$t1,skip
        addi    $v0,$0,1
skip:   nop
`);
    expect(program.words).toEqual([0x11090001, 0x20020001, 0x00000000]);
  });

  it('rejects syscall with its source line', () => {
    const result = assembleDrMips(`
.text
        nop
        syscall
`);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.line).toBe(4);
    expect(result.message).toMatch(/syscall/i);
  });
});
