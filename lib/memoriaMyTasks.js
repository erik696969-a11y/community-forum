// „Moje úlohy“: úlohy nemajú väzbu na účet (vykonávateľ a kontrolór sú voľný text),
// preto ich priraďujeme podľa mena a podľa funkcie v boarde (mandáty).

export function normalizeName(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Meno sedí, ak text obsahuje celé meno, alebo krstné meno aj priezvisko ako samostatné slová.
export function nameMatches(text, fullName) {
  const hay = normalizeName(text);
  const full = normalizeName(fullName);
  if (!hay || !full) return false;
  if (` ${hay} `.includes(` ${full} `)) return true;
  const parts = full.split(' ').filter((p) => p.length >= 2);
  if (parts.length < 2) return false;
  const words = new Set(hay.split(' '));
  return words.has(parts[0]) && words.has(parts[parts.length - 1]);
}

// Funkcie, ktoré má človek práve teraz (aktívny mandát s jeho účtom).
export function activePositions(mandates, profileId, today) {
  return [
    ...new Set(
      (mandates || [])
        .filter((m) => m.profile_id === profileId && !m.ended_on && m.starts_on <= today && (!m.ends_on || m.ends_on >= today))
        .map((m) => m.position)
    ),
  ];
}

// Funkcie, ktoré má len jeden človek; „board_member“ má viac ľudí, tak sa podľa nej nepriraďuje.
const PERSONAL_POSITIONS = ['president', 'vice_president', 'administrator'];

export function isMyTask(task, me) {
  if (!task || !me) return false;
  if (me.fullName && (nameMatches(task.executor_name, me.fullName) || nameMatches(task.supervisor_name, me.fullName))) return true;
  const positions = (me.positions || []).filter((p) => PERSONAL_POSITIONS.includes(p));
  return positions.includes(task.executor_role);
}

// Skupina pre zoznam: po termíne / do 7 dní / neskôr / bez termínu.
export function taskGroup(task, today, weekEnd) {
  if (!task.due_date) return 'noDate';
  if (task.due_date < today) return 'overdue';
  if (task.due_date <= weekEnd) return 'week';
  return 'later';
}
