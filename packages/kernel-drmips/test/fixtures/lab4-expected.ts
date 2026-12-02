// Lab 4 fixture. Expected values transcribed from
// /Users/wyli/org/26-aut/elec2350/labs/lab4/personal/ELEC2350_Lab4_verified_answers.md
// (the 27-signal × 8-cycle Part 1 table), checked against the official
// `pipeline-no-hazard-detection.cpu` in DrMIPS_ELEC2350.jar.
//
// The source is the exercise program without the student-ID header. There
// are ten instructions; `.data` holds 9, 7, 9 at byte addresses 0, 4, 8.

export const LAB4_SOURCE = `
.text
        lw      $t2,8($0)
        lw      $t1,4($0)
        add     $a0,$t2,$t1
        sub     $a1,$t2,$a0
        addi    $a2,$t2,19
        add     $v0,$t2,$t1
        nop
        nop
        nop
        sub     $v1,$t2,$v0
.data
        .word 0x9
        .word 0x7
        .word 0x9
`;

export const LAB4_WORDS = [
  0x8C0A0008, // lw   $t2,8($0)
  0x8C090004, // lw   $t1,4($0)
  0x01492020, // add  $a0,$t2,$t1
  0x01442822, // sub  $a1,$t2,$a0
  0x21460013, // addi $a2,$t2,19
  0x01491020, // add  $v0,$t2,$t1
  0x00000000, // nop
  0x00000000, // nop
  0x00000000, // nop
  0x01421822, // sub  $v1,$t2,$v0
];

export const LAB4_DATA = [9, 7, 9];

export interface ExpectedRow {
  label: string;
  values: [string, string, string, string, string, string, string, string];
}

/** The 27 worksheet rows, cycles 0–7. */
export const LAB4_EXPECTED: ExpectedRow[] = [
  { label: 'IF/ID Input - NewPC', values: ['0x04', '0x08', '0x0C', '0x10', '0x14', '0x18', '0x1C', '0x20'] },
  { label: 'IF/ID Input - Instruction', values: ['0x8C0A0008', '0x8C090004', '0x01492020', '0x01442822', '0x21460013', '0x01491020', '0x00000000', '0x00000000'] },
  { label: 'IF/ID Output - NewPC', values: ['0x00', '0x04', '0x08', '0x0C', '0x10', '0x14', '0x18', '0x1C'] },
  { label: 'IF/ID Output - Instruction', values: ['0x00000000', '0x8C0A0008', '0x8C090004', '0x01492020', '0x01442822', '0x21460013', '0x01491020', '0x00000000'] },
  { label: 'Register - ReadReg1', values: ['0d00', '0d00', '0d00', '0d10', '0d10', '0d10', '0d10', '0d00'] },
  { label: 'Register - ReadData1', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000009', '0x00000009', '0x00000000'] },
  { label: 'Register - ReadReg2', values: ['0d00', '0d10', '0d09', '0d09', '0d04', '0d06', '0d09', '0d00'] },
  { label: 'Register - ReadData2', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000007', '0x00000000'] },
  { label: 'Register - WriteReg', values: ['0d00', '0d00', '0d00', '0d00', '0d10', '0d09', '0d04', '0d05'] },
  { label: 'Register - WriteData', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000009', '0x00000007', '0x00000000', '0x00000000'] },
  { label: 'ID/EX Input - Rt', values: ['0d00', '0d10', '0d09', '0d09', '0d04', '0d06', '0d09', '0d00'] },
  { label: 'ID/EX Input - Rd', values: ['0d00', '0d00', '0d00', '0d04', '0d05', '0d00', '0d02', '0d00'] },
  { label: 'ID/EX Input - Imm', values: ['0x0000', '0x0008', '0x0004', '0x2020', '0x2822', '0x0013', '0x1020', '0x0000'] },
  { label: 'ID/EX Output - ReadData1', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000009', '0x00000009'] },
  { label: 'ID/EX Output - ReadData2', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000007'] },
  { label: 'ID/EX Output - Imm', values: ['0x00000000', '0x00000000', '0x00000008', '0x00000004', '0x00002020', '0x00002822', '0x00000013', '0x00001020'] },
  { label: 'ALU - In1', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000009', '0x00000009'] },
  { label: 'ALU - In2', values: ['0x00000000', '0x00000000', '0x00000008', '0x00000004', '0x00000000', '0x00000000', '0x00000013', '0x00000007'] },
  { label: 'ALU - Result', values: ['0x00000000', '0x00000000', '0x00000008', '0x00000004', '0x00000000', '0x00000000', '0x0000001C', '0x00000010'] },
  { label: 'EX/MEM Input - RegBankDst', values: ['0d00', '0d00', '0d10', '0d09', '0d04', '0d05', '0d06', '0d02'] },
  { label: 'Data Memory - Address', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000008', '0x00000004', '0x00000000', '0x00000000', '0x0000001C'] },
  { label: 'Data Memory - ReadData', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000009', '0x00000007', '0x00000000', '0x00000000', '0x00000000'] },
  { label: 'MEM/WB Input - Result', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000008', '0x00000004', '0x00000000', '0x00000000', '0x0000001C'] },
  { label: 'MEM/WB Input - RegBankDst', values: ['0d00', '0d00', '0d00', '0d10', '0d09', '0d04', '0d05', '0d06'] },
  { label: 'MEM/WB Output - Result', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000008', '0x00000004', '0x00000000', '0x00000000'] },
  { label: 'MEM/WB Output - ReadData', values: ['0x00000000', '0x00000000', '0x00000000', '0x00000000', '0x00000009', '0x00000007', '0x00000000', '0x00000000'] },
  { label: 'MEM/WB Output - RegBankDst', values: ['0d00', '0d00', '0d00', '0d00', '0d10', '0d09', '0d04', '0d05'] },
];

export const LAB4_FINAL_REGS = {
  a0: 0,
  a1: 0,
  v0: 16,
  v1: 0xFFFFFFF9,
  t1: 7,
  t2: 9,
  a2: 28,
} as const;
