import { describe, it, expect } from 'vitest';
import { normalizeInbox, isEmptyProposal, taskStatusPatch, decisionRows, decisionLinkRows, taskRows, inboxUserText } from '../memoriaInbox';

const refs = { T1: 'task-1', T2: 'task-2', S1: 'sup-1', Z1: 'tender-1', C1: 'contract-1' };
const TODAY = '2026-12-21';

describe('normalizeInbox', () => {
  it('maps references to ids and keeps a 4-of-5 vote', () => {
    const p = normalizeInbox(
      {
        decisions: [{ title: 'Garden contract', decision: 'Award the garden and pool contract.', decided_on: '2026-12-20', body: 'board', votes_for: 4, votes_against: null, tender_refs: ['Z1', 'Z9'], supplier_refs: ['S1'] }],
        new_tasks: [{ title: 'Sign the contract', executor_role: 'administrator', priority: 'normal', decision_index: 0, tender_ref: 'Z1' }],
        task_updates: [{ task_ref: 'T2', new_status: 'done', note: 'Palm removed.' }, { task_ref: 'T2', note: 'dup' }, { task_ref: 'T7', note: 'unknown' }],
        question: 'How did the fifth member vote?',
        document_hint: 'none',
      },
      refs,
      { today: TODAY }
    );
    expect(p.decisions[0]).toMatchObject({ votes_for: 4, votes_against: null, tender_ids: ['tender-1'], supplier_ids: ['sup-1'], date_assumed: false });
    expect(p.new_tasks[0]).toMatchObject({ decision_index: 0, tender_id: 'tender-1' });
    expect(p.task_updates).toEqual([{ task_id: 'task-2', new_status: 'done', note: 'Palm removed.' }]);
    expect(p.question).toBe('How did the fifth member vote?');
  });

  it('falls back to safe values and today for a missing date', () => {
    const p = normalizeInbox({ decisions: [{ title: '', decision: 'Approve budget', body: 'nonsense' }], new_tasks: [{ title: 'X', executor_role: 'boss', decision_index: 5 }], document_hint: 'weird' }, refs, { today: TODAY });
    expect(p.decisions[0]).toMatchObject({ body: 'board', decided_on: TODAY, date_assumed: true, title: 'Approve budget' });
    expect(p.new_tasks[0]).toMatchObject({ executor_role: 'administrator', decision_index: null, priority: 'normal' });
    expect(p.document_hint).toBe('none');
  });

  it('detects an empty proposal', () => {
    expect(isEmptyProposal(normalizeInbox({}, refs))).toBe(true);
  });
});

describe('save helpers', () => {
  it('builds a status patch like the Tasks tab', () => {
    expect(taskStatusPatch('done', 'ok', TODAY)).toEqual({ status: 'done', blocked_reason: null, completed_on: TODAY });
    expect(taskStatusPatch('blocked', 'Waiting for TW', TODAY)).toEqual({ status: 'blocked', blocked_reason: 'Waiting for TW', completed_on: null });
    expect(taskStatusPatch(null, 'note', TODAY)).toBeNull();
  });

  it('links new tasks to the saved decision and records the source', () => {
    const p = normalizeInbox(
      { decisions: [{ title: 'D', decision: 'Do it', body: 'board', unanimous: true, contract_refs: ['C1'] }], new_tasks: [{ title: 'T', executor_role: 'president', priority: 'high', decision_index: 0, due_text: 'within two weeks' }] },
      refs,
      { today: TODAY }
    );
    const [row] = decisionRows(p.decisions, { sourceNote: 'Inbox.' });
    expect(row).toMatchObject({ decided_on: TODAY, status: 'active', context: 'Unanimous. Inbox.' });
    expect(decisionLinkRows(p.decisions[0], 'dec-1')).toEqual([{ decision_id: 'dec-1', entity_type: 'contract', entity_id: 'contract-1' }]);
    const [task] = taskRows(p.new_tasks, ['dec-1'], { sourceNote: 'Inbox.' });
    expect(task).toMatchObject({ decision_id: 'dec-1', status: 'not_started', priority: 'high', description: '(within two weeks) Inbox.' });
    expect(taskRows(p.new_tasks, [null])[0].decision_id).toBeNull();
  });

  it('passes corrections to the AI after the input', () => {
    const t = inboxUserText({ text: '4 of 5 approved', corrections: ['', 'one voted against'] });
    expect(t).toContain('<input>\n4 of 5 approved');
    expect(t).toContain('- one voted against');
    expect(t).not.toContain('- \n');
  });
});
