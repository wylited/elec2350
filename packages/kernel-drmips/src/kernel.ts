import type { Kernel } from '@didact/kernel-mips';
import { DrMipsSession } from './session';

/** DrMIPS' Lab 4 five-stage pipeline, no forwarding or hazard detection. */
export const drmipsKernel: Kernel = {
  id: 'drmips-pipeline',
  label: 'MIPS · 5-stage pipeline (DrMIPS)',
  editorSyntax: 'asm-mips',
  features: { stepping: true },
  createSession: () => new DrMipsSession(),
};
