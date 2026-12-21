import {
  canMoveCampaign,
  type CampaignData,
  type CampaignStatus,
} from '@/domain/growth/campaign';
import { prisma } from '@/server/db';

const day = (s: string) => new Date(`${s}T00:00:00Z`);

export async function createCampaign(data: CampaignData, adminId: string): Promise<string> {
  const row = await prisma.campaign.create({
    data: {
      name: data.name,
      goal: data.goal,
      startAt: day(data.startAt),
      endAt: day(data.endAt),
      channels: data.channels,
      budgetBani: data.budgetBani,
      segmentId: data.segmentId,
      couponId: data.couponId,
      promotionId: data.promotionId,
      utmCampaign: data.utmCampaign,
      createdBy: adminId,
    },
  });
  return row.id;
}

export async function moveCampaign(
  id: string,
  to: CampaignStatus,
): Promise<'ok' | 'not_found' | 'not_allowed'> {
  const c = await prisma.campaign.findUnique({ where: { id }, select: { status: true } });
  if (!c) return 'not_found';
  if (!canMoveCampaign(c.status as CampaignStatus, to)) return 'not_allowed';
  await prisma.campaign.update({ where: { id }, data: { status: to } });
  return 'ok';
}

/** Only a draft or a cancelled campaign may be removed: anything that ran is part of the record. */
export async function deleteCampaign(id: string): Promise<boolean> {
  const r = await prisma.campaign.deleteMany({ where: { id, status: { in: ['draft', 'cancelled'] } } });
  return r.count > 0;
}

export const listCampaigns = () =>
  prisma.campaign.findMany({
    orderBy: [{ startAt: 'desc' }, { createdAt: 'desc' }],
    include: { segment: { select: { name: true } } },
    take: 200,
  });
