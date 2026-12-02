import { describe, expect, it } from 'vitest';
import { assembleDrMips } from '../src/dialect';
import { Pipeline } from '../src/pipeline';
import { renderPipelineHtml } from '../src/panels';
import { DrMipsSession } from '../src/session';
import { LAB4_SOURCE } from './fixtures/lab4-expected';

async function loadedSessions(src = LAB4_SOURCE) {
  const session = new DrMipsSession();
  const result = await session.load(src);
  if (!result.ok) throw new Error(`load failed: ${result.message}`);
  return session;
}

describe('pipeline panels', () => {
  it('exposes exactly the requested panel ids and no console', async () => {
    const session = await loadedSessions();
    const panels = session.state();
    expect(panels.map((p) => p.id)).toEqual([
      'pipe-status', 'pipe-timing', 'registers', 'listing', 'memory',
    ]);
    expect(panels.some((p) => p.kind === 'console')).toBe(false);
  });

  it('shows the status fields and a word-addressed data view', async () => {
    const session = await loadedSessions();
    const panels = session.state();
    const status = panels.find((p) => p.id === 'pipe-status');
    expect(status?.kind).toBe('fields');
    if (status?.kind !== 'fields') return;
    expect(status.fields.map((f) => f.key)).toEqual(['cycle', 'pc', 'retired', 'stalls', 'flushes']);
    expect(status.fields.find((f) => f.key === 'cycle')?.value).toBe('0');
    expect(status.fields.find((f) => f.key === 'pc')?.value).toBe('0x00000000');

    const memory = panels.find((p) => p.id === 'memory');
    expect(memory?.kind).toBe('hexdump');
    if (memory?.kind !== 'hexdump') return;
    expect(memory.rows.map((r) => r.addr)).toEqual([0, 4, 8]);
    expect(memory.rows[0]!.bytes).toEqual([9, 0, 0, 0]);
  });

  it('marks the current IF row in the listing', async () => {
    const session = await loadedSessions();
    const listing = session.state().find((p) => p.id === 'listing');
    expect(listing?.kind).toBe('listing');
    if (listing?.kind !== 'listing') return;
    expect(listing.rows).toHaveLength(10);
    expect(listing.rows[0]!.current).toBe(true);
    expect(listing.rows[0]!.text).toContain('lw');
    expect(listing.rows[0]!.line).toBe(3);
    expect(listing.rows[9]!.current).toBeUndefined();
  });

  it('renders the 27 worksheet rows capped at the current cycle', async () => {
    const session = await loadedSessions();
    const htmlPanel = session.state().find((p) => p.id === 'pipe-timing');
    expect(htmlPanel?.kind).toBe('html');
    if (htmlPanel?.kind !== 'html') return;
    expect(htmlPanel.html).toContain('IF/ID Input - NewPC');
    expect(htmlPanel.html).toContain('MEM/WB Output - RegBankDst');
    expect(htmlPanel.html).toContain('Cycle 0');
    expect(htmlPanel.html).not.toContain('Cycle 1');
    expect(htmlPanel.html).toContain('0x8C0A0008');

    await session.step();
    const after = session.state().find((p) => p.id === 'pipe-timing');
    if (after?.kind !== 'html') throw new Error('missing timing panel');
    expect(after.html).toContain('Cycle 1');
    expect(after.html).not.toContain('Cycle 2');
  });

  it('escapes source-derived strings in the timing HTML', async () => {
    const session = await loadedSessions(`
.text
        add     $t0,$0,$0   # <script>alert(1)</script>
.data
        .word   0x9
`);
    const htmlPanel = session.state().find((p) => p.id === 'pipe-timing');
    if (htmlPanel?.kind !== 'html') throw new Error('missing timing panel');
    expect(htmlPanel.html).not.toContain('<script>');
    expect(htmlPanel.html).toContain('&lt;script&gt;');
  });

  it('exports renderPipelineHtml for direct use', async () => {
    const session = await loadedSessions();
    const result = assembleDrMips(LAB4_SOURCE);
    if (!result.ok) throw new Error('assembly failed');
    const p = new Pipeline(result);
    const html = renderPipelineHtml(p.history, result);
    expect(html).toContain('drmips-timing');
    expect(html).toContain('Pipeline occupancy');
    expect(html).toContain('Pipeline registers');
    expect(session.state()).toHaveLength(5);
  });
});
