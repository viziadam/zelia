import { Badge, type BadgeVariant } from '@/components/ui';
import type { OrderStatus } from '@/domain/order-state';

const VARIANT: Record<OrderStatus, BadgeVariant> = {
  NEW: 'info',
  AWAITING_PAYMENT: 'low-stock',
  CONFIRMED: 'new',
  FORWARDED: 'info',
  SUPPLIER_CONFIRMED: 'info',
  SHIPPED: 'info',
  DELIVERED: 'new',
  CLOSED: 'info',
  CANCELLED: 'sale',
  RETURN_IN_PROGRESS: 'low-stock',
  REFUNDED: 'low-stock',
};

export function OrderStatusBadge({ status, label }: { status: OrderStatus; label: string }) {
  return (
    <Badge variant={VARIANT[status]} data-status={status}>
      {label}
    </Badge>
  );
}
