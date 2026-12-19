import { describe, it, expect } from 'vitest';
import { sanitizeHandoverHtml, parseRecipients, buildHandoverEmail } from '../memoriaHandoverEmail';

describe('sanitizeHandoverHtml', () => {
  it('keeps tables and text, drops attributes and styles them inline', () => {
    const out = sanitizeHandoverHtml('<section class="mt-6"><h3 class="x">Tasks</h3><table class="w-full"><tr><td class="py-1">A &amp; B</td></tr></table></section>');
    expect(out).toContain('<h3 style=');
    expect(out).toContain('A &amp; B');
    expect(out).not.toContain('class=');
  });
  it('removes scripts, links, images, event handlers and comments', () => {
    const out = sanitizeHandoverHtml('<p onclick="x()">Hi<script>alert(1)</script><a href="https://evil">link</a><img src=x onerror=alert(1)><!-- c --></p>');
    expect(out).toBe('<p style="font-size:14px;margin:4px 0;">Hilink</p>');
  });
  it('marks overdue dates red and DEMO pills', () => {
    expect(sanitizeHandoverHtml('<span class="text-red-700 font-semibold">1/1/2026</span>')).toContain('color:#b91c1c');
    expect(sanitizeHandoverHtml('<span class="x" title="DEMO">DEMO</span>')).toContain('dashed');
  });
});

describe('parseRecipients', () => {
  it('splits, dedupes and reports invalid addresses', () => {
    const r = parseRecipients('a@b.es, A@b.es; c@d.com\nnot-an-email');
    expect(r.valid).toEqual(['a@b.es', 'c@d.com']);
    expect(r.invalid).toEqual(['not-an-email']);
  });
  it('handles empty input', () => {
    expect(parseRecipients('')).toEqual({ valid: [], invalid: [] });
  });
});

describe('buildHandoverEmail', () => {
  it('escapes the sender name and note and builds an attachment', () => {
    const m = buildHandoverEmail({ html: '<p>x</p>', lang: 'es', senderName: '<b>Erik</b>', community: 'Hacienda', dateLabel: '19/12/2026', note: 'Hola\n<i>ok</i>' });
    expect(m.subject).toBe('Dossier de traspaso – Hacienda – 19/12/2026');
    expect(m.html).toContain('&lt;b&gt;Erik&lt;/b&gt;');
    expect(m.html).toContain('Hola<br>&lt;i&gt;ok&lt;/i&gt;');
    expect(m.fileName).toBe('handover-pack-19-12-2026.html');
    expect(m.fileHtml).toContain('<p style=');
  });
});
