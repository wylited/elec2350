// Thin composition layer: @didact/core owns the org parser, block runtimes,
// machine panel, and theme. This file supplies the pages and the kernels.
import { mountSite } from '@didact/core';
import type { PageSpec } from '@didact/core';
import { asm64Kernel } from '@didact/kernel-asm64';
import { cKernel } from '@didact/kernel-c';
import { mipsKernel } from '@didact/kernel-mips';
import { drmipsKernel } from '@computer-org/kernel-drmips';
// Pre-rendered prose math and static diagrams; compiled from the org pages
// by apps/site/typst/vite.ts. The executable typst KERNEL stays separate.
import typstArtifacts from 'virtual:didact-typst';
import './drmips.css';

// Nav order, by page file stem. Add a stem here when you add a page.
const PAGE_ORDER = [
  'start',
  'number-systems-and-twos-complement',
  'mips-isa-and-arithmetic',
  'memory-alignment-and-endianness',
  'control-flow-and-c-translation',
  'machine-code-and-addressing',
  'procedures-and-the-stack',
  'multiply-divide-and-ieee754',
  'performance-and-amdahl',
  'digital-logic-for-datapaths',
  'single-cycle-datapath-and-control',
  'multicycle-and-pipelining',
  'pipeline-hazards-and-forwarding',
  'memory-hierarchy-and-finals-gym',
  'finals-mcq-bank',
  'finals-tf-bank',
  'finals-long-questions',
] as const;

// Every lesson is one .org file in src/pages; the nav title comes from its
// #+TITLE: line (the file stem is the fallback).
const sources = import.meta.glob('./pages/*.org', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const pages: PageSpec[] = [];
for (const name of PAGE_ORDER) {
  const orgSource = sources[`./pages/${name}.org`];
  if (orgSource === undefined) {
    // A typo'd stem must not blank the site — skip loudly instead.
    console.warn(`apps/site: page "${name}" is in PAGE_ORDER but ./pages/${name}.org does not exist — skipped`);
    continue;
  }
  pages.push({
    title: orgSource.match(/^#\+TITLE:\s*(.+)$/m)?.[1]?.trim() || name,
    orgSource,
    file: `${name}.org`,
  });
}
for (const path of Object.keys(sources)) {
  if (PAGE_ORDER.includes(path.replace(/^\.\/pages\/|\.org$/g, '') as never)) continue;
  console.warn(`apps/site: ${path} is not in PAGE_ORDER — page not shown (add its stem to PAGE_ORDER in src/main.ts)`);
}
if (pages.length === 0) throw new Error('apps/site: no pages resolved — check src/pages/*.org and PAGE_ORDER');

const root = document.getElementById('root');
if (!root) throw new Error('apps/site: #root not found');

mountSite({
  root,
  kernels: [asm64Kernel, mipsKernel, drmipsKernel, cKernel],
  pages,
  brand: 'ELEC2350',
  // the lesson list is the primary way around the site
  navView: 'pages',
  typst: { artifacts: typstArtifacts },
});
