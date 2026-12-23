import { describe, it, expect } from 'vitest';
import { buildMemoriaContext } from '../memoriaContext';

describe('buildMemoriaContext', () => {
  const data = {
    suppliers: [{ id: 's1', name: 'Verde Costa', category: 'gardening', status: 'active', conflict_of_interest_checked: false, is_demo: true }],
    ratings: [{ supplier_id: 's1', rating: 4, rated_on: '2026-03-31', comment: 'ok' }],
    contracts: [{ id: 'c1', subject: 'Gardening', supplier_id: 's1', status: 'active', starts_on: '2025-11-01', ends_on: '2026-12-31', auto_renew: true, notice_period_days: 60, amount: 4350, currency: 'EUR', payment_frequency: 'monthly', tender_id: null }],
    tenders: [], quotes: [],
    invoices: [
      { supplier_id: 's1', invoice_date: '2026-01-28', total_amount: 100, category: 'gardening', payment_status: 'paid' },
      { supplier_id: 's1', invoice_date: '2026-02-28', total_amount: 50.5, category: 'gardening', payment_status: 'overdue', invoice_number: 'X1' },
    ],
    decisions: [{ id: 'd1', title: 'Award', decided_on: '2025-09-24', body: 'board', decision: 'Verde Costa', status: 'active' }],
    tasks: [{ title: 'Review', status: 'not_started', due_date: '2026-01-01', executor_role: 'administrator', decision_id: 'd1' }],
    obligations: [], meetings: [], meetingItems: [],
  };
  const ctx = buildMemoriaContext(data, '2026-09-25');

  it('marks demo records and missing checks', () => {
    expect(ctx).toContain('Verde Costa [DEMO]');
    expect(ctx).toContain('conflict-of-interest checked: NO');
    expect(ctx).toContain('tender: NONE');
  });
  it('summarises invoices by supplier and year', () => {
    expect(ctx).toContain('Verde Costa 2026: 2 invoices, 150.50 EUR');
  });
  it('flags overdue tasks and invoices needing attention', () => {
    expect(ctx).toMatch(/Review.*OVERDUE/);
    expect(ctx).toContain('X1');
  });

  describe('task details and meeting notes', () => {
    const d2 = {
      ...data,
      tasks: [
        { id: 't1', title: 'EGM: agenda and notice', status: 'in_progress', executor_role: 'administrator', description: 'Agenda: (1) bank access; (2) Mi Hacienda.\n\nMore text.' },
        { id: 't2', title: 'Old done task', status: 'done', completed_on: '2026-01-10', executor_role: 'administrator', description: 'Should not be shown' },
        { id: 't3', title: 'Long task', status: 'not_started', executor_role: 'administrator', description: 'x'.repeat(2000) },
      ],
      taskUpdates: [
        { task_id: 't1', note: 'First update', created_at: '2026-09-01T10:00:00Z' },
        { task_id: 't1', note: 'Status → In progress', created_at: '2026-09-02T10:00:00Z' },
        { task_id: 't1', note: 'Second update', created_at: '2026-09-03T10:00:00Z' },
        { task_id: 't1', note: 'Third update', created_at: '2026-09-04T10:00:00Z' },
        { task_id: 't1', note: 'Fourth update', created_at: '2026-09-05T10:00:00Z' },
        { task_id: 't2', note: 'Old update', created_at: '2026-01-05T10:00:00Z' },
      ],
      meetings: [{ id: 'm1', title: 'EGM', meeting_on: '2026-10-08', body: 'general_extraordinary', status: 'planned', meeting_time: '10:30', location: 'Co-working room', notes: 'Second call 11:00.' }],
      meetingItems: [{ meeting_id: 'm1', position: 2, title: 'Mi Hacienda' }],
    };
    const c2 = buildMemoriaContext(d2, '2026-09-25');

    it('includes task descriptions and the newest updates, newest first', () => {
      expect(c2).toContain('details: Agenda: (1) bank access; (2) Mi Hacienda. More text.');
      expect(c2).toMatch(/update 2026-09-05: Fourth update[\s\S]*update 2026-09-04: Third update[\s\S]*update 2026-09-03: Second update/);
      expect(c2).not.toContain('First update');
      expect(c2).not.toContain('Status → In progress');
    });
    it('leaves out details of tasks done long ago and shortens long text', () => {
      expect(c2).toContain('Old done task');
      expect(c2).not.toContain('Should not be shown');
      expect(c2).not.toContain('Old update');
      expect(c2).toMatch(/details: x{599}…/);
      expect(c2).not.toMatch(/x{601}/);
    });
    it('includes meeting time, place, notes and agenda items', () => {
      expect(c2).toContain('time 10:30 | place Co-working room');
      expect(c2).toContain('notes: Second call 11:00.');
      expect(c2).toContain('2. Mi Hacienda');
    });
  });
});
