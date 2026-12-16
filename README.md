# Computer Organization (ELEC2350)

A fully client-side interactive study site for HKUST **ELEC2350: Introduction
to Computer Organization and Design** (MIPS32 + C). Seventeen literate Org-mode
guides interleave explanations, datapath diagrams, worked exam drills,
and editable code blocks that run live in the browser — driving a live MIPS32
register, disassembly, memory, and console panel alongside a WebAssembly C
compiler.

Built on the [didact](https://github.com/wylited/didact) framework: Org-mode
pages, a kernel per language, no server, and no runtime network beyond
same-origin assets.

## Quickstart

```sh
pnpm install
pnpm dev
```

`pnpm dev` copies the pinned engine assets into `apps/site/public/vendor*`
and starts Vite. The site opens on `start.org` (course roadmap and study
order).

## What runs

| Kernel | Engine | Panel |
| --- | --- | --- |
| MIPS32 (`@didact/kernel-mips`) | Pure-TypeScript MIPS32 assembler + interpreter | 32 GPRs + `PC`/`HI`/`LO`, instruction decode/control x-ray, step/breakpoint debugger, program listing, `.data` + stack hexdump, console |
| DrMIPS pipeline (`@computer-org/kernel-drmips`) | Pure-TypeScript five-stage pipeline with separate instruction/data memories | cycle status, occupancy staircase, 27-row Lab 4 timing worksheet, registers, program listing, `.data` hexdump |
| C (`@didact/kernel-c`) | clang/LLVM 22 via `@yowasp/clang` (wasm) | compiler output, exit code, binary size, `.wasm` hexdump |

Everything is local: `@didact/core` parses the Org subset, owns the block
runtime and panel host, and supplies the textbook-light theme.

## Curriculum (17 Pages)

Pages live in `apps/site/src/pages/*.org` and follow the sequence in
`PAGE_ORDER` (`apps/site/src/main.ts`); see [CONTENT.md](./CONTENT.md) for the
full syllabus mapping.

1. `start.org` — Course roadmap, MIPS32 debugger orientation, and finals checklist
2. `number-systems-and-twos-complement.org` — Binary/hex, two's complement, overflow, sign/zero extension
3. `mips-isa-and-arithmetic.org` — Register file, R/I arithmetic, shifts, logical ops, pseudoinstructions
4. `memory-alignment-and-endianness.org` — Byte addressing, alignment, endianness, `lw`/`sw`/`lb`/`lbu`/`lh`/`lhu`
5. `control-flow-and-c-translation.org` — Branches, `slt`/`slti`, loops, C-to-MIPS translation, `switch` jump tables
6. `machine-code-and-addressing.org` — R/I/J encodings, 5 MIPS addressing modes, hand assembly/disassembly
7. `procedures-and-the-stack.org` — Calling convention, leaf vs non-leaf frames, recursion, tail-call optimization
8. `multiply-divide-and-ieee754.org` — Shift-add multiply/divide, `HI`/`LO`, IEEE 754 single/double, FP addition
9. `performance-and-amdahl.org` — Iron Law, weighted CPI, dynamic memory accesses, Amdahl's Law, benchmarks
10. `digital-logic-for-datapaths.org` — CMOS, K-maps with don't-cares, CLA, 32-bit ALU, flip-flops, timing, FSMs
11. `single-cycle-datapath-and-control.org` — 9-instruction datapath, Main/ALU control, extensions, DrMIPS latencies, stuck-at faults
12. `multicycle-and-pipelining.org` — 10-state multi-cycle FSM, 5-stage pipeline, register bit widths, throughput vs latency
13. `pipeline-hazards-and-forwarding.org` — Structural/data/control hazards, forwarding & HDU equations, branch prediction, Lab 4
14. `memory-hierarchy-and-finals-gym.org` — Direct-mapped & set-associative caches, AMAT, split I/D CPI, 5-shape finals gym
15. `finals-mcq-bank.org` — 45 worked multiple-choice questions with collapsible solutions
16. `finals-tf-bank.org` — 100 true/false verification statements with explanations
17. `finals-long-questions.org` — 5 multi-part long-form exam questions with hints and full solutions

## Layout

```
apps/site/             index.html, 17 ELEC2350 .org pages, typst pipeline, kernels
packages/core/         org parser, block editor/runtime, site chrome, theme (from didact)
packages/kernel-asm64/ x86-64 Unicorn/Keystone/Capstone kernel
packages/kernel-c/     WebAssembly clang/LLVM C kernel
packages/kernel-mips/  pure-TypeScript MIPS32 assembler + simulator kernel
packages/kernel-drmips/ DrMIPS-dialect five-stage pipeline kernel
scripts/               vendored engine assets + didact framework sync
```

## Build & Checks

```sh
pnpm build     # static site in apps/site/dist (Vite base: './')
pnpm preview   # serve the built site
pnpm typecheck
pnpm test
pnpm lint
pnpm typst:check
```

## Deployment

GitHub Actions deploys the site to GitHub Pages on every push to `main` (and
via manual `workflow_dispatch`). In the repository settings, set **Pages →
Build and deployment → Source** to **GitHub Actions**; the workflow builds
`apps/site/dist` and publishes it. Vite uses relative `base: './'` asset paths,
so the same build works from a project page such as `/elec2350/` without
configuration changes. A separate CI workflow runs typecheck, lint, tests,
Typst validation, and the production build on pushes and pull requests.

## Updating the didact framework

`packages/core` and the `packages/kernel-*` packages are vendored from a
[didact](https://github.com/wylited/didact) checkout (`../didact` by default,
or `DIDACT_DIR`). The repo stays standalone: `pnpm install`, `pnpm build`
and `pnpm test` never need didact.

With a clean working tree and didact at the commit to adopt:

```sh
pnpm didact:sync      # copy core + the kernels' source and package files
pnpm install
node scripts/sync-vendors.mjs
pnpm test
pnpm didact:check     # verify the copies match .didact-version
```

The sync owns `src/`, `vendor/`, `package.json` and `THIRD-PARTY.md`; this
repo owns `test/`, `lesson/`, `apps/site/` and the typst pipeline. Edit the
framework in didact and sync, not in the vendored copies.
