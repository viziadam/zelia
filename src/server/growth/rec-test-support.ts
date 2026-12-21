import type { RecRow, RecStore } from './recommendations';

/** In-memory recommendation store for unit tests. */
export function memoryStore(): RecStore & { rows: RecRow[] } {
  const rows: RecRow[] = [];
  let n = 0;
  return {
    rows,
    async find(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async create(data) {
      const row = {
        id: `rec_${++n}`,
        status: 'new',
        rationale: '',
        evidence: {},
        before: null,
        applied: null,
        expectedImpact: '',
        source: 'rule',
        aiJobId: null,
        createdAt: new Date('2026-12-10T10:00:00Z'),
        decidedBy: null,
        decidedAt: null,
        appliedAt: null,
        measureAt: null,
        outcome: null,
        rejectReason: null,
        ...data,
      } as RecRow;
      rows.push(row);
      return row;
    },
    async update(id, data) {
      const row = rows.find((r) => r.id === id)!;
      Object.assign(row, data);
      return row;
    },
    async openLowRisk() {
      return rows.filter((r) => r.status === 'new' && r.risk === 'low');
    },
  };
}
