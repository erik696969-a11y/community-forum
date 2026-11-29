import { describe, it, expect } from 'vitest';
import { nameMatches, activePositions, isMyTask, taskGroup } from '../memoriaMyTasks';

describe('nameMatches', () => {
  it('matches the full name ignoring accents and case', () => {
    expect(nameMatches('Erik Kril (board)', 'Erik Kríl')).toBe(true);
    expect(nameMatches('marcelo fuentes cuevas', 'Marcelo Fuentes Cuevas')).toBe(true);
  });
  it('matches first and last name in another order or with a middle name', () => {
    expect(nameMatches('Kril, Erik', 'Erik Kril')).toBe(true);
    expect(nameMatches('Marcelo Fuentes', 'Marcelo Fuentes Cuevas')).toBe(false);
    expect(nameMatches('Marcelo F. Cuevas', 'Marcelo Fuentes Cuevas')).toBe(true);
  });
  it('does not match a first name alone or part of a word', () => {
    expect(nameMatches('Erik', 'Erik Kril')).toBe(false);
    expect(nameMatches('Erikson Krilova', 'Erik Kril')).toBe(false);
    expect(nameMatches('', 'Erik Kril')).toBe(false);
  });
});

describe('activePositions', () => {
  const today = '2026-11-29';
  it('keeps only current mandates of this person', () => {
    const m = [
      { profile_id: 'a', position: 'president', starts_on: '2026-04-23', ends_on: '2027-04-23', ended_on: null },
      { profile_id: 'a', position: 'board_member', starts_on: '2025-04-01', ends_on: '2026-04-01', ended_on: null },
      { profile_id: 'b', position: 'vice_president', starts_on: '2026-04-23', ends_on: null, ended_on: null },
      { profile_id: 'a', position: 'administrator', starts_on: '2026-01-01', ends_on: null, ended_on: '2026-06-01' },
    ];
    expect(activePositions(m, 'a', today)).toEqual(['president']);
  });
});

describe('isMyTask', () => {
  const me = { fullName: 'Erik Kril', positions: ['board_member'] };
  it('finds tasks by executor or supervisor name', () => {
    expect(isMyTask({ executor_name: 'Erik Kril', executor_role: 'board_member' }, me)).toBe(true);
    expect(isMyTask({ executor_name: 'Inmho', supervisor_name: 'Erik Kril', executor_role: 'administrator' }, me)).toBe(true);
  });
  it('does not assign by the shared board-member role', () => {
    expect(isMyTask({ executor_name: '', executor_role: 'board_member' }, me)).toBe(false);
  });
  it('assigns by a personal role such as president', () => {
    expect(isMyTask({ executor_name: null, executor_role: 'president' }, { fullName: 'Marcelo X', positions: ['president'] })).toBe(true);
  });
});

describe('taskGroup', () => {
  it('sorts into overdue / week / later / no date', () => {
    expect(taskGroup({ due_date: '2026-11-20' }, '2026-11-29', '2026-12-06')).toBe('overdue');
    expect(taskGroup({ due_date: '2026-12-06' }, '2026-11-29', '2026-12-06')).toBe('week');
    expect(taskGroup({ due_date: '2026-12-07' }, '2026-11-29', '2026-12-06')).toBe('later');
    expect(taskGroup({ due_date: null }, '2026-11-29', '2026-12-06')).toBe('noDate');
  });
});
