import { describe, expect, it } from 'vitest';
import { assembleDrMips } from '../src/dialect';
import { Pipeline } from '../src/pipeline';
import { timingRows } from '../src/panels';
import { DrMipsSession } from '../src/session';
import {
  LAB4_EXPECTED,
  LAB4_FINAL_REGS,
  LAB4_SOURCE,
} from './fixtures/lab4-expected';

function pipeline(src = LAB4_SOURCE): Pipeline {
  const result = assembleDrMips(src);
  if (!result.ok) throw new Error(`assembly failed at line ${result.line}: ${result.message}`);
  return new Pipeline(result);
}

describe('five-stage pipeline: Lab 4 timing', () => {
  it('starts at cycle 0 with PC=0 and an empty pipeline', () => {
    const s = pipeline().snapshot;
    expect(s.cycle).toBe(0);
    expect(s.pc).toBe(0);
    expect(s.ifIdIn).toMatchObject({ newPC: 4, instruction: 0x8C0A0008, valid: true });
    expect(s.ifIdOut).toMatchObject({ newPC: 0, instruction: 0, valid: false });
    expect(s.idExOut.valid).toBe(false);
    expect(s.exMemOut.valid).toBe(false);
    expect(s.memWbOut.valid).toBe(false);
    expect(s.retired).toBe(0);
    expect(s.stall).toBe(false);
    expect(s.flush).toBe(false);
  });

  it('reproduces every one of the 27 rows for cycles 0 through 7', () => {
    const p = pipeline();
    for (let cycle = 0; cycle < 8; cycle++) {
      const snap = p.snapshot;
      expect(snap.cycle).toBe(cycle);
      const rows = timingRows(snap);
      expect(rows.map((r) => r.label)).toEqual(LAB4_EXPECTED.map((r) => r.label));
      for (let r = 0; r < LAB4_EXPECTED.length; r++) {
        expect(rows[r]!.value, `${rows[r]!.label}, cycle ${cycle}`)
          .toBe(LAB4_EXPECTED[r]!.values[cycle]);
      }
      p.step();
    }
  });

  it('drains after 10 instructions in 14 cycles with the Lab 4 registers', () => {
    const p = pipeline();
    expect(p.run()).toBe(true);
    expect(p.cycle).toBe(14);
    expect(p.retired).toBe(10);
    expect(p.regs[4]).toBe(LAB4_FINAL_REGS.a0);
    expect(p.regs[5]).toBe(LAB4_FINAL_REGS.a1);
    expect(p.regs[2]).toBe(LAB4_FINAL_REGS.v0);
    expect(p.regs[3]).toBe(LAB4_FINAL_REGS.v1);
    expect(p.regs[9]).toBe(LAB4_FINAL_REGS.t1);
    expect(p.regs[10]).toBe(LAB4_FINAL_REGS.t2);
    expect(p.regs[6]).toBe(LAB4_FINAL_REGS.a2);
  });

  it('reports retired instructions, not cycles, through the Session contract', async () => {
    const session = new DrMipsSession();
    expect(await session.load(LAB4_SOURCE)).toMatchObject({ ok: true });
    const result = await session.run();
    expect(result).toMatchObject({ finished: true, steps: 10 });
  });

  it('keeps $t2 stale through step 4 and commits it at the end of step 4', () => {
    const p = pipeline();
    for (let i = 0; i < 4; i++) p.step();
    expect(p.snapshot.cycle).toBe(4);
    expect(p.snapshot.regs[10]).toBe(0); // lw $t2 is in WB now; write lands after this cycle
    p.step();
    expect(p.snapshot.cycle).toBe(5);
    expect(p.snapshot.regs[10]).toBe(9);
  });

  it('flushes IF/ID, ID/EX and EX/MEM on a taken branch and redirects the PC', () => {
    const p = pipeline(`
.text
        beq     $t0,$t0,target
        addi    $t1,$0,1
        addi    $t2,$0,2
target: addi    $t3,$0,3
`);
    p.step();
    p.step();
    p.step();
    expect(p.snapshot.cycle).toBe(3);
    expect(p.snapshot.flush).toBe(true);
    expect(p.snapshot.exMemOut.control.branch).toBe(1);

    const after = p.step();
    expect(after.cycle).toBe(4);
    expect(after.pc).toBe(12);
    expect(after.ifIdOut.valid).toBe(false);
    expect(after.idExOut.valid).toBe(false);
    expect(after.exMemOut.valid).toBe(false);
    expect(after.ifIdIn.instruction).toBe(0x200B0003); // addi $t3,$0,3
    expect(p.flushes).toBe(3);

    expect(p.run()).toBe(true);
    expect(p.regs[11]).toBe(3);
    expect(p.regs[9]).toBe(0); // squashed
    expect(p.regs[10]).toBe(0); // squashed
  });
});
