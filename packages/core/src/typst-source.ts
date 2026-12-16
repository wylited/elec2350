// typst-source.ts — the contract between the build-time Typst pipeline and
// the browser renderer: which org text is math, which org src blocks are
// static diagrams, and how both are keyed.
//
// Website content is pre-rendered (packages/vite/src/typst/prerender.ts or
// the Vite plugin) into `TypstArtifacts`; rendering is a pure lookup, so this
// module has no engine, no DOM and no Node dependencies. The executable `typst`
// KERNEL is a separate layer and never imports this file.
//
// Grammar (org-babel compatible):
//   $…$    inline math (no space just inside either delimiter)
//   $$…$$  display math
//   =…= ~…~ code/verbatim spans are literal; \$ is a literal dollar
//   #+BEGIN_SRC typst :results svg   → static diagram (pre-rendered SVG)
//   #+BEGIN_SRC typst               → executable kernel block (unchanged)
//   #+BEGIN_SRC typst :file x.svg   → static diagram (same as :results svg)
//
// Collection mirrors rendering: links split first (only a description is
// inline content), then emphasis (`*`/`/` recurse, `=`/`~` are literal), and
// only then is math read from each remaining run. Fold bodies are walked the
// same way the renderer walks them.

import type { OrgNode } from './org';

/** One pre-rendered formula: MathML (default) plus an SVG fallback. */
export interface TypstMathArtifact {
  mathml: string;
  svg: string;
}

/** Everything the build pipeline produces for the site's org sources. */
export interface TypstArtifacts {
  /** Keyed by `mathKey(source, display)`. */
  math: Record<string, TypstMathArtifact>;
  /** Keyed by `diagramKey(source)`; value is a self-contained `<svg>`. */
  diagrams: Record<string, string>;
  /** Typst's MathML layout CSS, emitted once per document by the engine. */
  mathCss: string;
  /**
   * Lazy per-page artifacts, keyed by page file name (`'c.org'`).
   *
   * When present, the site loads a page's own `math`/`diagrams` before it
   * swaps that page in, so a page never carries another page's SVGs in the
   * entry chunk. The top-level `math`/`diagrams` are then only a fallback
   * (they may be empty, e.g. when the Vite plugin's `perPage` mode is on);
   * mount-time indices such as heading slugs fall back to the source text.
   */
  pages?: Record<
    string,
    () => Promise<Pick<TypstArtifacts, 'math' | 'diagrams'>>
  >;
}

/** What the renderer needs: pre-rendered artifacts plus the math mode. */
export interface TypstRenderOptions {
  artifacts: TypstArtifacts;
  /** 'mathml' (default) keeps text selectable; 'svg' is pixel-exact. */
  math?: 'mathml' | 'svg';
}

export interface TypstMathSource {
  src: string;
  display: boolean;
}

export interface TypstSources {
  math: TypstMathSource[];
  diagrams: string[];
}

/** One piece of org inline text after math extraction. */
export type TypstTextPart =
  | { kind: 'text'; text: string }
  | { kind: 'math'; src: string; display: boolean };

/** Stable key for a formula: display flag plus the exact (trimmed) source. */
export function mathKey(src: string, display: boolean): string {
  return `${display ? 'D' : 'I'}:${normalizeTypst(src)}`;
}

/** Stable key for a diagram: the exact (trimmed) block source. */
export function diagramKey(src: string): string {
  return normalizeTypst(src);
}

/**
 * The one normalization both sides use; never change without the pipeline.
 * Only surrounding whitespace is dropped: collapsing inner runs would merge
 * sources that differ inside string literals (`"a  b"` vs `"a b"`) and make
 * two distinct figures share one artifact.
 */
export function normalizeTypst(src: string): string {
  return src.trim();
}

/** True when a src block is a static diagram rather than a kernel block. */
export function isTypstDiagram(node: { lang: string; headers: string }): boolean {
  if (node.lang !== 'typst') return false;
  return /(?:^|\s):results\s+svg\b|(?:^|\s):file\s+\S+/.test(node.headers);
}

/** One inline construct the renderer and math collector both honor. */
export type OrgInlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'link'; target: string; label: string }
  | { kind: 'emphasis'; marker: '*' | '/'; inner: string }
  | { kind: 'code'; marker: '=' | '~'; body: string };

/**
 * Split org inline text into literal text and math. Code/verbatim spans are
 * copied verbatim (a `$` inside `=…=` is not math), `\$` is a literal dollar,
 * `$$…$$` is display and `$…$` inline. A span must be non-empty and may not
 * begin or end with whitespace; an unmatched `$` is literal text.
 */
export function splitTypstMath(text: string): TypstTextPart[] {
  const parts: TypstTextPart[] = [];
  let buf = '';
  const flush = (): void => {
    if (buf !== '') {
      parts.push({ kind: 'text', text: buf });
      buf = '';
    }
  };
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c === '\\' && text[i + 1] === '$') {
      buf += '$';
      i += 2;
      continue;
    }
    if (c === '=' || c === '~') {
      const span = findInlineSpanAt(text, i);
      if (span !== null) {
        buf += text.slice(i, span.end);
        i = span.end;
        continue;
      }
    }
    if (c !== '$') {
      buf += c;
      i++;
      continue;
    }
    const math = findMathSpanAt(text, i);
    if (math === null) {
      buf += c;
      i++;
      continue;
    }
    flush();
    parts.push({ kind: 'math', src: math.src, display: math.display });
    i = math.end;
  }
  flush();
  return parts;
}

/**
 * Org's delimiter rules for `$…$` (org-element.el
 * `org-element-latex-fragment-parser`): the character after the opening `$`
 * may not be whitespace or `, . ;`, and the closing `$` must follow a
 * non-space, non-`, .` character and be followed by whitespace, punctuation,
 * a bracket, a quote, or end of line. Without the trailing rule, `$x$y` and
 * `a$x$b` would be math here but literal text in Emacs.
 */
const ORG_MATH_OPEN_BLOCKED = /[\s,.;]/;
const ORG_MATH_CLOSE_BEFORE = /[\s,.]/;
const ORG_MATH_AFTER = /^$|[\s.,;:!?'"()[\]{}<>-]/;

/** Index of the closing `$`/`$$` for a math span starting at `from`. */
function findMathClose(text: string, from: number, display: boolean): number {
  let i = from;
  while (i < text.length) {
    const c = text[i]!;
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '$') {
      if (display) {
        if (text[i + 1] === '$' && i > from) return i;
        i++;
        continue;
      }
      // Org takes the next `$` as the close and rejects the whole fragment
      // if either neighbour fails; it never retries a later dollar.
      const before = text[i - 1]!;
      const after = text[i + 1] ?? '';
      return i > from &&
        !ORG_MATH_CLOSE_BEFORE.test(before) &&
        ORG_MATH_AFTER.test(after)
        ? i
        : -1;
    }
    i++;
  }
  return -1;
}

/** A complete math span starting at `start`, or null. */
function findMathSpanAt(
  text: string,
  start: number,
): { src: string; display: boolean; end: number } | null {
  if (text[start] !== '$') return null;
  const display = text[start + 1] === '$';
  const open = display ? start + 2 : start + 1;
  if (open >= text.length) return null;
  // Inline math may not be space-padded ($ x $ is not math); display math
  // conventionally is ($$ x $$), so only trim its source at the end.
  if (!display && ORG_MATH_OPEN_BLOCKED.test(text[open]!)) return null;
  const close = findMathClose(text, open, display);
  if (close === -1) return null;
  return {
    src: text.slice(open, close),
    display,
    end: close + (display ? 2 : 1),
  };
}

/** True when text after a candidate `=` looks like the expression goes on
 *  (`=y += 1=`, `=a <= b=`), as opposed to `=ID*= / =IF*=` where the span
 *  genuinely ends in an operator character. */
function continuesAfterEq(text: string, after: number): boolean {
  return /^\s*(?:[\w(["'$~!]|[+-](?=[\w(.\d]))/.test(text.slice(after));
}

/** Index of a code/verbatim span's closing marker, or -1. */
function findCodeSpanClose(text: string, start: number): number {
  const marker = text[start]!;
  for (let i = start + 2; i < text.length; i++) {
    if (text[i] !== marker) continue;
    const next = i + 1 < text.length ? text[i + 1]! : '';
    const before = text[i - 1]!;
    // Org: a closing marker cannot follow whitespace.
    if (/\s/.test(before)) continue;
    if (marker === '~') {
      // Verbatim cannot contain `~`: the first candidate ends it or invalidates it.
      return /[\w/]/.test(next) ? -1 : i;
    }
    // `=`: a `=` is content when the expression continues around it.
    // Word, bracket, quote, sign, or an open parenthesis as the first body
    // character means an operand follows (`=f(x=[])=`, `=a == b=`).
    if (/[\w/]/.test(next)) {
      // `=slt=/=slti=`: this `=` closes before another code span.
      if (next !== '/' || (text[i + 2] !== '=' && text[i + 2] !== '~')) continue;
    }
    if (next === '=') continue;
    if (next === '(' || next === '[' || next === '{' || next === '"' || next === "'") continue;
    if ((next === '+' || next === '-') && /\d/.test(text[i + 2] ?? '')) continue;
    const prev2 = i > 1 ? text[i - 2]! : '';
    // A spaced binary operator's `=` is content (`=x &&= y=`), while `=&&=`
    // and `=||=` can end right after the operator.
    const continues = continuesAfterEq(text, i + 1);
    if (continues && before === '&' && prev2 === '&' && i > 2 && /\s/.test(text[i - 3]!)) continue;
    if (continues && before === '|' && prev2 === '|' && i > 2 && /\s/.test(text[i - 3]!)) continue;
    if (continues && '%&|^:'.includes(before) && /\s/.test(prev2)) continue;
    // An arithmetic operator inside a longer body continues the expression
    // (`=a == b=`, `=y += 1=`), but a one-character operator (`=<=`, `=!=`)
    // is the whole code span, and a span may end in an operator (`=ID*=`).
    if (continues && '=!<>+*/-'.includes(before) && i > start + 2) continue;
    return i;
  }
  return -1;
}

/** A code/verbatim/emphasis span starting at `start`, without marker contents. */
function findInlineSpanAt(
  text: string,
  start: number,
): { marker: '*' | '/' | '=' | '~'; end: number } | null {
  const marker = text[start] as '*' | '/' | '=' | '~';
  const prev = start > 0 ? text[start - 1]! : '';
  const first = text[start + 1];
  if (first === undefined) return null;
  if (marker === '*' || marker === '/') {
    if (/[\w/]/.test(prev)) return null;
    if (/\s/.test(first) || first === marker) return null;
    for (let i = start + 2; i < text.length; i++) {
      if (text[i] !== marker) continue;
      const next = text[i + 1] ?? '';
      return /[\w/]/.test(next) ? null : { marker, end: i + 1 };
    }
    return null;
  }
  if (/\s/.test(first) || first === marker) return null;
  if (/\w/.test(prev)) return null;
  const close = findCodeSpanClose(text, start);
  return close === -1 ? null : { marker, end: close + 1 };
}

// Org link: `[[target]]` or `[[target][description]]`. Targets and
// descriptions cannot contain `[`/`]`; that is org's own limitation.
const RE_LINK = /\[\[([^\[\]]+)\](?:\[([^\]]*)\])?\]/;

/**
 * Scan org inline text from left to right into links, emphasis, code spans,
 * and literal runs. A construct wins when its opening marker is reached first;
 * literal runs may still contain math/escapes for the math splitter. This is
 * the single grammar the renderer and the Typst collector both use.
 */
export function scanOrgInline(text: string): OrgInlineToken[] {
  const tokens: OrgInlineToken[] = [];
  let last = 0;
  let i = 0;
  const flush = (end: number): void => {
    if (end > last) tokens.push({ kind: 'text', text: text.slice(last, end) });
  };
  while (i < text.length) {
    const c = text[i]!;
    if (c === '\\' && text[i + 1] === '$') {
      i += 2;
      continue;
    }
    if (c === '$') {
      // Math protects its contents from emphasis/code/link syntax.
      const math = findMathSpanAt(text, i);
      if (math !== null) {
        i = math.end;
        continue;
      }
      i++;
      continue;
    }
    if (c === '[' && text.startsWith('[[', i)) {
      const m = RE_LINK.exec(text.slice(i));
      if (m !== null && m.index === 0) {
        flush(i);
        const target = m[1]!;
        const desc = m[2];
        // org's default description hides the file: scheme; an empty
        // `[[target][]]` falls back to the target instead of an empty label.
        const label = desc !== undefined && desc !== ''
          ? desc
          : target.replace(/^file:/i, '');
        tokens.push({ kind: 'link', target, label });
        i += m[0].length;
        last = i;
        continue;
      }
    }
    if (c === '*' || c === '/' || c === '=' || c === '~') {
      const span = findInlineSpanAt(text, i);
      if (span !== null) {
        flush(i);
        const inner = text.slice(i + 1, span.end - 1);
        if (span.marker === '*' || span.marker === '/') {
          tokens.push({ kind: 'emphasis', marker: span.marker, inner });
        } else {
          tokens.push({ kind: 'code', marker: span.marker, body: inner });
        }
        i = span.end;
        last = i;
        continue;
      }
    }
    i++;
  }
  flush(text.length);
  return tokens;
}

/**
 * Report the formulas in one literal run of org text.
 */
function addMathRuns(
  run: string,
  add: (src: string, display: boolean) => void,
): void {
  for (const part of splitTypstMath(run)) {
    if (part.kind === 'math') add(part.src, part.display);
  }
}

/**
 * Report every formula a browser would render from one org inline text.
 * Mirrors `renderInline` step for step: links, emphasis and code spans use
 * the same scanner; emphasis and link labels recurse; code/verbatim text is
 * literal (no dollars become math).
 */
function addTypstMath(
  text: string,
  add: (src: string, display: boolean) => void,
): void {
  for (const token of scanOrgInline(text)) {
    if (token.kind === 'text') addMathRuns(token.text, add);
    else if (token.kind === 'link') addTypstMath(token.label, add);
    else if (token.kind === 'emphasis') addTypstMath(token.inner, add);
  }
}

/** All text-bearing inline content in an org node, in document order. */
function inlineTexts(node: OrgNode): string[] {
  switch (node.kind) {
    case 'title':
    case 'subtitle':
    case 'heading':
    case 'para':
      return [node.text];
    case 'list':
      return node.items;
    case 'table':
      return [...node.head, ...node.rows.flat()];
    default:
      return [];
  }
}

/** Collect every formula and diagram the build pipeline must render. */
export function collectTypstSources(doc: readonly OrgNode[]): TypstSources {
  const math: TypstMathSource[] = [];
  const diagrams: string[] = [];
  const seenMath = new Set<string>();
  const seenDiagrams = new Set<string>();
  const emitMath = (src: string, display: boolean): void => {
    const key = mathKey(src, display);
    if (seenMath.has(key)) return;
    seenMath.add(key);
    math.push({ src, display });
  };
  // Fold bodies are rendered as part of the same document, in place, so the
  // walk recurses rather than treating a fold as opaque.
  const visit = (nodes: readonly OrgNode[]): void => {
    for (const node of nodes) {
      if (node.kind === 'fold') {
        visit(node.doc);
        continue;
      }
      if (node.kind === 'src') {
        if (!isTypstDiagram(node)) continue;
        const key = diagramKey(node.code);
        if (!seenDiagrams.has(key)) {
          seenDiagrams.add(key);
          diagrams.push(node.code);
        }
        // Only static diagrams render a `#+CAPTION:` figcaption
        // (`render.ts`); a kernel block's caption never reaches the page,
        // so a formula there would be compiled for nothing.
        if (node.caption !== null) addTypstMath(node.caption, emitMath);
        continue;
      }
      for (const text of inlineTexts(node)) addTypstMath(text, emitMath);
    }
  };
  visit(doc);
  return { math, diagrams };
}
