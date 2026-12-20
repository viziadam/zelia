import type { AiJobRow, AiJobStore, NewAiJob } from './store';

/** In-memory job store for unit tests. */
export function memoryStore(): AiJobStore & { rows: AiJobRow[] } {
  const rows: AiJobRow[] = [];
  let n = 0;
  return {
    rows,
    async findReusable(kind, promptVersion, inputHash) {
      return (
        [...rows]
          .reverse()
          .find(
            (r) =>
              r.kind === kind &&
              r.promptVersion === promptVersion &&
              r.inputHash === inputHash &&
              r.status !== 'FAILED',
          ) ?? null
      );
    },
    async create(job: NewAiJob) {
      const row: AiJobRow = {
        id: `job_${++n}`,
        batchId: null,
        status: 'PENDING',
        tokensIn: 0,
        tokensOut: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costMicroUsd: 0,
        output: null,
        error: null,
        createdAt: new Date('2026-12-10T10:00:00Z'),
        finishedAt: null,
        ...job,
      };
      rows.push(row);
      return row;
    },
    async update(id, patch) {
      Object.assign(
        rows.find((r) => r.id === id)!,
        patch,
      );
    },
    async pendingBatches() {
      const g = new Map<string, AiJobRow[]>();
      for (const r of rows)
        if (r.status === 'PENDING' && r.mode === 'BATCH' && r.batchId)
          g.set(r.batchId, [...(g.get(r.batchId) ?? []), r]);
      return [...g].map(([batchId, jobs]) => ({ batchId, jobs }));
    },
    async pendingOlderThan(before, mode) {
      return rows.filter((r) => r.status === 'PENDING' && r.mode === mode && r.createdAt < before);
    },
    async spent() {
      return {
        cost: rows.reduce((a, r) => a + r.costMicroUsd, 0),
        reserved: rows
          .filter((r) => r.status === 'PENDING')
          .reduce((a, r) => a + r.reservedMicroUsd, 0),
      };
    },
  };
}
