import { Badge, type BadgeVariant } from '@/components/ui';
import type { ReturnStatus } from '@/domain/rma';

const VARIANT: Record<ReturnStatus, BadgeVariant> = {
  REQUESTED: 'low-stock',
  APPROVED: 'info',
  RECEIVED: 'info',
  REFUNDED: 'new',
  REJECTED: 'sale',
};

export function ReturnStatusBadge({ status, label }: { status: ReturnStatus; label: string }) {
  return (
    <Badge variant={VARIANT[status]} data-status={status}>
      {label}
    </Badge>
  );
}
