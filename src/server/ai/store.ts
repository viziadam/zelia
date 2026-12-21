import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/server/db';

export type AiJobRow = {
  id: string;
  kind: string;
  model: string;
  effort: string;
  mode: 'SYNC' | 'BATCH';
  batchId: string | null;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  promptVersion: number;
  inputHash: string;
  tokensIn: number;
  tokensOut: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costMicroUsd: number;
  reservedMicroUsd: number;
  output: unknown;
  error: string | null;
  createdAt: Date;
  finishedAt: Date | null;
};

export type NewAiJob = Pick<
  AiJobRow,
  'kind' | 'model' | 'effort' | 'mode' | 'promptVersion' | 'inputHash' | 'reservedMicroUsd'
>;
export type AiJobPatch = Partial<Omit<AiJobRow, 'id' | 'kind' | 'createdAt'>>;

/** Where the AI jobs live; the runner talks to this interface, tests use an in-memory one. */
export interface AiJobStore {
  /** The newest succeeded or pending job for the same prompt (the same input is never paid twice). */
  findReusable(kind: string, promptVersion: number, inputHash: string): Promise<AiJobRow | null>;
  create(job: NewAiJob): Promise<AiJobRow>;
  get(id: string): Promise<AiJobRow | null>;
  update(id: string, patch: AiJobPatch): Promise<void>;
  /** Pending batch jobs, grouped by batch. */
  pendingBatches(): Promise<{ batchId: string; jobs: AiJobRow[] }[]>;
  /** Pending jobs created before `before`, of the given mode. */
  pendingOlderThan(before: Date, mode: 'SYNC' | 'BATCH'): Promise<AiJobRow[]>;
  /** Cost of the jobs created since `since`, plus what pending jobs hold back. */
  spent(since: Date): Promise<{ cost: number; reserved: number }>;
}

const toRow = (r: {
  [K in keyof AiJobRow]: AiJobRow[K];
}): AiJobRow => r;

export const prismaAiJobStore: AiJobStore = {
  async findReusable(kind, promptVersion, inputHash) {
    const row = await prisma.aiJob.findFirst({
      where: { kind, promptVersion, inputHash, status: { in: ['SUCCEEDED', 'PENDING'] } },
      orderBy: { createdAt: 'desc' },
    });
    return row ? toRow(row) : null;
  },
  async create(job) {
    return toRow(await prisma.aiJob.create({ data: job }));
  },
  async get(id) {
    const row = await prisma.aiJob.findUnique({ where: { id } });
    return row ? toRow(row) : null;
  },
  async update(id, patch) {
    const { output, ...rest } = patch;
    await prisma.aiJob.update({
      where: { id },
      data: {
        ...rest,
        ...(output !== undefined ? { output: output as Prisma.InputJsonValue } : {}),
      },
    });
  },
  async pendingBatches() {
    const rows = await prisma.aiJob.findMany({
      where: { status: 'PENDING', mode: 'BATCH', batchId: { not: null } },
      orderBy: { createdAt: 'asc' },
    });
    const groups = new Map<string, AiJobRow[]>();
    for (const r of rows) groups.set(r.batchId!, [...(groups.get(r.batchId!) ?? []), toRow(r)]);
    return [...groups].map(([batchId, jobs]) => ({ batchId, jobs }));
  },
  async pendingOlderThan(before, mode) {
    const rows = await prisma.aiJob.findMany({
      where: { status: 'PENDING', mode, createdAt: { lt: before } },
    });
    return rows.map(toRow);
  },
  async spent(since) {
    const [done, pending] = await Promise.all([
      prisma.aiJob.aggregate({
        where: { createdAt: { gte: since } },
        _sum: { costMicroUsd: true },
      }),
      prisma.aiJob.aggregate({
        where: { status: 'PENDING' },
        _sum: { reservedMicroUsd: true },
      }),
    ]);
    return { cost: done._sum.costMicroUsd ?? 0, reserved: pending._sum.reservedMicroUsd ?? 0 };
  },
};
