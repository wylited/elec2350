# Authoring Contract — Computer Organization (ELEC2350)

Read this before writing or editing any lesson page. The site uses `@didact/core`'s
hand-written org-mode subset (`packages/core/src/org.ts`), not full Emacs Org.
Unsupported org syntax will render as literal text or vanish.

## 1. File layout and supported org subset

One lesson per file in `apps/site/src/pages/<stem>.org`, registered in
`PAGE_ORDER` in `apps/site/src/main.ts`.

Supported nodes only:

- `#+TITLE: ...` — first non-blank line (`<h1>`).
- `#+SUBTITLE: ...` — optional second line (one sentence of orientation).
- `* Heading` / `** Subheading` — builds the page contents rail. Never `***`.
- Plain paragraphs separated by one blank line. Consecutive non-blank lines are
  joined with spaces.
- Flat `- item` or `+ item` lists. One line per item; indented continuation
  lines are appended. No nested lists, no numbered lists (`1.`).
- Tables: first row is header, optional `|---+---|` separator.
- `#+NAME: slug` (optional) immediately before `#+BEGIN_SRC <lang>` / `#+END_SRC`.
  Put at most one `#+NAME:` on a block; a second one overwrites the first.
- `#+CAPTION: ...` on the next `#+BEGIN_SRC` block or `typst` diagram (inline markup allowed).
- `#+EXERCISE: ...` + `#+CHECK: ...` immediately before a source block — turns the
  block into a checked exercise whose normalized console output must equal the
  check string.
- `#+RESULTS:` followed by `: `-prefixed lines — canned output matching live execution.
- `#+BEGIN_HINT` / `#+BEGIN_SOLUTION` folds (end with `#+END_HINT` / `#+END_SOLUTION`).
- `#+BEGIN_SRC diagram` — ASCII diagrams, at most 76 columns, spaces only, no tabs.
- `#+BEGIN_SRC typst :results svg` — pre-rendered Typst SVG diagram (run `pnpm typst:check`).
- `#+BEGIN_SRC text` — static listings, hardware/control traces, and `* Sources`.

Inline markup: `*bold*`, `/italic/`, `=code=`, `~verbatim~`, `$inline math$`,
`$$display math$$`, `[[target]]` / `[[target][description]]` links, and image
paragraphs `[[path/to/image.png][description]]`.
- Emphasis markers must not touch word characters: `=lw $t0, 0($s0)=`, not `=lw=x`.
- Wrap symbols containing `*` (like `=n * 4=`, `=2 * 4=`) in `=code=` or spaces
  around `*` (`n * 4`), never touching a word character, so asterisks never
  trigger accidental bolding.
- Math is Typst syntax and is protected from emphasis/code parsing; code and
  verbatim spans are literal and protect `$` and `~`. Avoid single-operator code
  spans such as `=<=` (write `~<=~`, or `=a <= b=` for a full comparison); never
  put `~` register prefixes inside `=...=` spans (write `=lw rt, offset(rs)=`).
- Internal links resolve against page slugs in `PAGE_ORDER`; external links use
  `http(s)`/`mailto`. Image paragraphs render as captioned figures and local
  assets live in `apps/site/public/`.
- Unsupported/forbidden: footnotes, blockquotes, `#+BEGIN_EXAMPLE`, or `#`
  comments in prose (a line starting with `#` outside a code block is dropped
  unless it is a directive). Avoid backticks — the subset uses `=code=`.

## 2. Executable kernels and code block rules

Every executable block runs in a **fresh machine/namespace**. Nothing is shared
across blocks.

### MIPS32 blocks (`#+BEGIN_SRC mips`)

Runs on `@didact/kernel-mips` (pure TypeScript SPIM/MARS-style MIPS32 interpreter
with breakpoints, stepping, Registers, Program Listing, `.data` Hexdump, and
Console panels):

- Segments: `.text` starts at `0x00400000`; `.data` starts at `0x10010000`;
  `$sp` starts at `0x7fffeffc`; `$gp` starts at `0x10008000`.
- End every normal program with `li $v0, 10` / `syscall` (otherwise falling off
  the end of `.text` raises an error).
- Supported syscalls ONLY:
  - `1`: print signed 32-bit int in `$a0`
  - `4`: print NUL-terminated string at address `$a0`
  - `10`: exit(0)
  - `11`: print ASCII char (`$a0 & 0xff`)
  (No syscall 5 `read_int` — put test inputs in `.data` or immediates.)
- Supported real instructions:
  - R-type: `add`, `addu`, `sub`, `subu`, `and`, `or`, `xor`, `nor`, `slt`, `sltu`,
    `sll`, `srl`, `sra`, `sllv`, `srlv`, `srav`, `jr`, `jalr`, `syscall`,
    `mult`, `multu`, `div` (2-op), `divu`, `mfhi`, `mflo`, `mthi`, `mtlo`.
  - I-type: `addi`, `addiu`, `slti`, `sltiu`, `andi`, `ori`, `xori`, `lui`,
    `beq`, `bne`, `blez`, `bgtz`, `bltz`, `bgez`,
    `lw`, `lh`, `lhu`, `lb`, `lbu`, `sw`, `sh`, `sb`.
  - J-type: `j`, `jal`.
- Supported pseudo-instructions: `nop`, `move`, `not`, `neg`, `li`, `la`,
  `mul`, `rem`, `div` (3-op), `beqz`, `bnez`, `b`, `blt`, `bgt`, `ble`, `bge`.
- IMPORTANT kernel rules:
  - `addi`/`addiu`/`slti`/`sltiu` reject unsigned 32768..65535 (must be `-32768..32767`).
  - `andi`/`ori`/`xori` require `0..65535` (they reject `-1`; use `0xFFFF` and
    note in prose that SPIM/HW1 writes `-1` which encodes as `0xFFFF`).
  - `add`/`addi`/`sub` trap on signed 32-bit overflow; `addu`/`addiu`/`subu` wrap.
  - Memory is big-endian by default (the ELEC2350 convention; SPIM/MARS on
    x86 hosts are little-endian). Pass `{ endian: 'little' }` only when an
    example explicitly demonstrates little-endian byte order, and state the
    byte order whenever teaching byte layout.
  - No branch delay slots (MARS/SPIM teaching mode).
  - Trailing `# comment` on lines shows up in the listing panel — comment
    non-obvious lines cleanly.
- Every non-faulting `mips` block MUST have an exact `#+RESULTS:` block matching
  its console output (or omit `#+RESULTS:` only if the block deliberately demonstrates
  a runtime trap/error, and state the exact expected trap message in prose).

### DrMIPS pipeline blocks (`#+BEGIN_SRC drmips-pipeline`)

Runs on `@computer-org/kernel-drmips`, a five-stage pipeline matching the Lab 4
datapath (no forwarding, no hazard detection, branches resolved in MEM):
- DrMIPS dialect only: `.text` and `.data` both start at address `0`; branch
  operands are pc-relative **word** offsets; no `syscall`, `li`, `move`, `la`,
  or `hi`/`lo`; supported mnemonics are `nop`, `add`, `sub`, `and`, `or`, `nor`,
  `slt`, `addi`, `lw`, `sw`, `beq`, `bne`.
- `Run` reports retired instructions, not cycles. The *Pipeline* panel's `cycle`
  field is the cycle count (Lab 4: 14 cycles for 10 instructions); `Step`
  advances one clock edge and appends that cycle to the 27-row timing worksheet.
- No `#+RESULTS:` block: the kernel has no console. Use prose to state the
  expected architectural state (registers, cycle count), or a separate `mips`
  block for console output.
- Do not expect sequential-interpreter values: a consumer immediately after a
  `lw` reads the stale register because Lab 4 has no forwarding or stall logic.

### C blocks (`#+BEGIN_SRC c`)

Runs on `@didact/kernel-c` (clang/LLVM 22 compiled to WebAssembly):
- Standard C (`#include <stdio.h>`, `#include <stdint.h>`, `#include <inttypes.h>`).
- Great for IEEE 754 bit-level inspection (`union { float f; uint32_t u; }`),
  two's complement bit patterns, and side-by-side C-to-MIPS verification.
- Deterministic output, fast execution, exact `#+RESULTS:` block.

## 3. Pedagogy, scope, and prose style

- Pages may run roughly 300–1000 lines depending on topic — thorough enough to
  stand alone for final exam mastery without padding.
- Ground every fact, instruction subset, control signal, timing formula, and
  exam convention in the ELEC2350 F26 course archive (`resources/notes/`).
- Intuition before formalism: explain *why* the hardware or ISA works this way
  before showing the table or formula. Define every term on first use.
- Direct the reader to the live panels ("Run this block and check the =Registers=
  and =Program= panels: ..."). Name breakpoints when stepping illuminates state.
- Include at least one diagram (ASCII `diagram` <= 76 cols or pre-rendered
  `typst` SVG) and at least one structured reference/mapping table per page.
- Tone: terse, second-person, concrete, peer-level. No filler, no hype
  ("powerful", "seamless", "master", "delve"), no "simply/just/obviously",
  no emoji, no exclamation marks.
- Every lesson page carries at least one checked exercise (`#+EXERCISE:` +
  `#+CHECK:` on a source block, normally a runnable `mips` program) so page
  completion has a verifiable checkmark. Every end-of-chapter/drill question
  must have a matching answer in the `#+BEGIN_SOLUTION` fold immediately after
  the question set, and every question inside `finals-*` question banks keeps
  its own solution fold directly underneath.
- End every lesson page with:
  - `* Drill` — timed exam-style exercises (statement + constraints + target
    time) followed by a `#+BEGIN_SOLUTION` fold with matching answers.
  - `* Common traps` — the exact mistakes that lose marks on ELEC2350 exams.
  - `* Sources` — `#+BEGIN_SRC text` listing the ELEC2350 lecture/tutorial/lab/HW
    references and textbook sections (Patterson & Hennessy COD MIPS ed.).
  - The `finals-*` question banks instead organize numbered questions with a
    solution fold directly under each question (and checked assembly exercises),
    then end with `* Sources`.
