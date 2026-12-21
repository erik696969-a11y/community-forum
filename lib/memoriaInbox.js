// Memoria — „Schránka“: člen boardu napíše, nadiktuje alebo vloží e-mail či súbor,
// AI z toho navrhne rozhodnutia, nové úlohy a zmeny stavu existujúcich úloh.
// Nič sa neukladá bez potvrdenia („Áno, uložiť“). Spoločná logika pre API a obrazovku;
// bez závislostí, testovateľná.

import { EXECUTOR_ROLES, TASK_STATUSES } from './memoriaMinutes';

export const DECISION_BODIES = ['board', 'general_meeting', 'president', 'president_administrator', 'administrator'];
export const DOCUMENT_HINTS = ['none', 'minutes', 'invoices', 'contract', 'quote'];
export const INBOX_MAX_TEXT_CHARS = 60000;

const DATE = { type: ['string', 'null'], description: 'YYYY-MM-DD' };
const REFS = (prefix, what) => ({ type: 'array', items: { type: 'string' }, description: `References (${prefix}1, ${prefix}2 …) of existing ${what} this is clearly about. Empty if none.` });

export const INBOX_TOOL = {
  name: 'record_inbox',
  description: 'Record what a board member reported: decisions taken, new actions, and progress on existing tasks. Use null for anything not stated. Never invent.',
  input_schema: {
    type: 'object',
    properties: {
      decisions: {
        type: 'array',
        description: 'Each formal decision or resolution that was taken (approved, rejected, agreed). Not plans or opinions.',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short title, output language, e.g. "Garden and pool maintenance contract".' },
            decision: { type: 'string', description: 'What was decided, one or two sentences, output language.' },
            decided_on: { ...DATE, description: 'Date of the decision. Compute relative dates ("yesterday", "on Friday") from today\'s date. Null if unknown.' },
            body: { type: 'string', enum: DECISION_BODIES, description: 'Who decided: board = Junta Directiva (default), general_meeting = owners\' meeting (AGM/EGM), president, president_administrator, administrator.' },
            votes_for: { type: ['integer', 'null'] },
            votes_against: { type: ['integer', 'null'] },
            votes_abstain: { type: ['integer', 'null'] },
            unanimous: { type: ['boolean', 'null'] },
            rationale: { type: ['string', 'null'], description: 'Why, only if stated.' },
            supplier_refs: REFS('S', 'suppliers'),
            tender_refs: REFS('Z', 'tenders'),
            contract_refs: REFS('C', 'contracts'),
          },
          required: ['title', 'decision', 'body'],
        },
      },
      new_tasks: {
        type: 'array',
        description: 'Each NEW action someone must carry out that is not already an open task in the list.',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'The action, imperative, output language.' },
            description: { type: ['string', 'null'] },
            decision_index: { type: ['integer', 'null'], description: '0-based index in decisions of the decision this action carries out.' },
            executor_role: { type: 'string', enum: EXECUTOR_ROLES, description: 'Who must do it. Board resolutions are executed by the administrator unless someone else is named.' },
            executor_name: { type: ['string', 'null'], description: 'Person or company as written.' },
            due_date: { ...DATE, description: 'Deadline. Compute relative deadlines from today\'s date and put the original words in due_text.' },
            due_text: { type: ['string', 'null'] },
            priority: { type: 'string', enum: ['normal', 'high'] },
            tender_ref: { type: ['string', 'null'] },
            contract_ref: { type: ['string', 'null'] },
          },
          required: ['title', 'executor_role', 'priority'],
        },
      },
      task_updates: {
        type: 'array',
        description: 'Progress reported on EXISTING open tasks (T-references). Only when clearly the same task.',
        items: {
          type: 'object',
          properties: {
            task_ref: { type: 'string' },
            new_status: { type: ['string', 'null'], enum: [...TASK_STATUSES, null], description: 'Only if clearly stated: done, in_progress, blocked (waiting for someone/something), cancelled.' },
            note: { type: 'string', description: 'What was reported, one sentence, output language.' },
          },
          required: ['task_ref', 'note'],
        },
      },
      question: { type: ['string', 'null'], description: 'At most ONE short question, only if an essential fact is missing or ambiguous (e.g. how the remaining members voted, the date of a decision). Output language. Null otherwise.' },
      document_hint: { type: 'string', enum: DOCUMENT_HINTS, description: 'minutes = the text is the full minutes of a meeting; invoices = an accounting/financial report or list of invoices or payments; contract / quote = a contract or an offer. none otherwise.' },
    },
    required: ['decisions', 'new_tasks', 'task_updates', 'question', 'document_hint'],
  },
};

export function inboxSystemPrompt({ today, outLang, author, contextText }) {
  return [
    'You help the board (Junta Directiva) of a residential community of owners in Benahavís, Spain, keep its records ("Memoria").',
    'A board member has written, dictated or pasted something (a note, an email, a document). It may be in any language; dictation may contain recognition errors.',
    `Today is ${today}. The person writing is ${author || 'a board member'}. "I" and "me" refer to them.`,
    'Record only what the text says: decisions taken, new actions with who and by when, and progress on existing tasks.',
    'Prefer linking to an existing open task (task_updates) over creating a new task for the same thing.',
    'If the text gives a vote like "4 of 5 voted yes", record votes_for 4 and ask in question how the remaining member voted (against, abstained or absent), unless the text says it.',
    'Do not name individual owners; roles and board members\' or companies\' names are fine.',
    `Write all free text in ${outLang}.`,
    'Do not judge or recommend anything. Always answer by calling the tool exactly once.',
    '',
    'Existing Memoria records:',
    contextText || '(none)',
  ].join('\n');
}

// Text, ktorý dostane AI: pôvodný vstup a opravy, ktoré k nemu člen boardu dopísal.
export function inboxUserText({ text, corrections = [] }) {
  const parts = [];
  if (text) parts.push(`<input>\n${text}\n</input>`);
  const fixes = corrections.map((c) => (typeof c === 'string' ? c.trim() : '')).filter(Boolean);
  if (fixes.length) {
    parts.push(`<corrections>\nThe board member checked your previous reading and added (these override the input):\n${fixes.map((c) => `- ${c}`).join('\n')}\n</corrections>`);
  }
  parts.push('Record what this reports.');
  return parts.join('\n\n');
}

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const int = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
const refIds = (list, refs, prefix) => [...new Set((list || []).filter((r) => typeof r === 'string' && r.startsWith(prefix) && refs[r]).map((r) => refs[r]))];
const ref = (r, refs, prefix) => (typeof r === 'string' && r.startsWith(prefix) && refs[r] ? refs[r] : null);

// Odpoveď AI → čistý návrh so skutočnými id a bezpečnými hodnotami.
export function normalizeInbox(data, refs = {}, { today } = {}) {
  const d = data || {};
  const decisions = (Array.isArray(d.decisions) ? d.decisions : [])
    .filter((x) => str(x?.decision))
    .map((x) => {
      const unanimous = x.unanimous === true;
      return {
        title: str(x.title) || str(x.decision).slice(0, 80),
        decision: str(x.decision),
        decided_on: isDate(x.decided_on) ? x.decided_on : null,
        date_assumed: !isDate(x.decided_on),
        body: DECISION_BODIES.includes(x.body) ? x.body : 'board',
        votes_for: int(x.votes_for),
        votes_against: int(x.votes_against),
        votes_abstain: int(x.votes_abstain),
        unanimous,
        rationale: str(x.rationale),
        supplier_ids: refIds(x.supplier_refs, refs, 'S'),
        tender_ids: refIds(x.tender_refs, refs, 'Z'),
        contract_ids: refIds(x.contract_refs, refs, 'C'),
      };
    })
    .map((x) => (x.decided_on ? x : { ...x, decided_on: today || null }));
  const new_tasks = (Array.isArray(d.new_tasks) ? d.new_tasks : [])
    .filter((a) => str(a?.title))
    .map((a) => ({
      title: str(a.title),
      description: str(a.description),
      decision_index: int(a.decision_index) !== null && a.decision_index < decisions.length ? a.decision_index : null,
      executor_role: EXECUTOR_ROLES.includes(a.executor_role) ? a.executor_role : 'administrator',
      executor_name: str(a.executor_name),
      due_date: isDate(a.due_date) ? a.due_date : null,
      due_text: str(a.due_text),
      priority: a.priority === 'high' ? 'high' : 'normal',
      tender_id: ref(a.tender_ref, refs, 'Z'),
      contract_id: ref(a.contract_ref, refs, 'C'),
    }));
  const seen = new Set();
  const task_updates = (Array.isArray(d.task_updates) ? d.task_updates : [])
    .filter((u) => typeof u?.task_ref === 'string' && u.task_ref.startsWith('T') && refs[u.task_ref] && !seen.has(u.task_ref) && seen.add(u.task_ref))
    .map((u) => ({
      task_id: refs[u.task_ref],
      new_status: TASK_STATUSES.includes(u.new_status) ? u.new_status : null,
      note: str(u.note) || '—',
    }));
  return {
    decisions,
    new_tasks,
    task_updates,
    question: str(d.question),
    document_hint: DOCUMENT_HINTS.includes(d.document_hint) ? d.document_hint : 'none',
  };
}

export function isEmptyProposal(p) {
  return !p || (!p.decisions.length && !p.new_tasks.length && !p.task_updates.length);
}

// Zmena úlohy pri uložení „zmeny stavu“ zo Schránky (rovnaké pravidlá ako v karte Úlohy).
export function taskStatusPatch(newStatus, note, today) {
  if (!newStatus) return null;
  return {
    status: newStatus,
    blocked_reason: newStatus === 'blocked' ? (str(note) || '—') : null,
    completed_on: newStatus === 'done' ? today : null,
  };
}

// Riadky pre memoria_decisions (bez id); zdroj sa uloží do „context“.
export function decisionRows(decisions, { sourceNote, isDemo = false } = {}) {
  return decisions.map((x) => ({
    title: x.title,
    decision: x.decision,
    decided_on: x.decided_on,
    body: x.body,
    rationale: x.rationale,
    votes_for: x.votes_for,
    votes_against: x.votes_against,
    votes_abstain: x.votes_abstain,
    context: [x.unanimous ? 'Unanimous.' : null, sourceNote].filter(Boolean).join(' ') || null,
    status: 'active',
    is_demo: isDemo,
  }));
}

export function decisionLinkRows(decision, decisionId) {
  return [
    ...decision.supplier_ids.map((id) => ({ decision_id: decisionId, entity_type: 'supplier', entity_id: id })),
    ...decision.tender_ids.map((id) => ({ decision_id: decisionId, entity_type: 'tender', entity_id: id })),
    ...decision.contract_ids.map((id) => ({ decision_id: decisionId, entity_type: 'contract', entity_id: id })),
  ];
}

// Riadky pre memoria_tasks; decisionIds = id uložených rozhodnutí v poradí návrhu (null = neuložené).
export function taskRows(tasks, decisionIds = [], { sourceNote, isDemo = false } = {}) {
  return tasks.map((a) => ({
    title: a.title,
    description: [a.description, a.due_text ? `(${a.due_text})` : null, sourceNote].filter(Boolean).join(' ') || null,
    decision_id: a.decision_index !== null ? decisionIds[a.decision_index] || null : null,
    executor_role: a.executor_role,
    executor_name: a.executor_name,
    due_date: a.due_date,
    priority: a.priority,
    status: 'not_started',
    tender_id: a.tender_id,
    contract_id: a.contract_id,
    is_demo: isDemo,
  }));
}
