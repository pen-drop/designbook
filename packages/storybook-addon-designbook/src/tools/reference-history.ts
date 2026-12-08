/**
 * Revision policy for references: per id, the highest-numbered published revision is current;
 * the rest is history, newest first, unpublished last. No `node:` imports — the pages use it too.
 */
export interface ReferenceGroup<E> {
  id: string;
  current: E;
  history: E[];
}

export function groupByReference<E extends { id: string; number?: number }>(entries: E[]): ReferenceGroup<E>[] {
  const byId = new Map<string, E[]>();
  for (const e of entries) byId.set(e.id, [...(byId.get(e.id) ?? []), e]);
  return [...byId].map(([id, list]) => {
    const [current, ...history] = [...list].sort((a, b) => (b.number ?? -Infinity) - (a.number ?? -Infinity));
    return { id, current: current!, history };
  });
}
