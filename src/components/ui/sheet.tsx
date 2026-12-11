'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type SheetSide = 'bottom' | 'left' | 'right';

const sideClasses: Record<SheetSide, string> = {
  bottom:
    'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-xl animate-[shop-slide-in-bottom_var(--duration-slow)_var(--ease-standard)]',
  left: 'inset-y-0 left-0 w-[min(90vw,24rem)] animate-[shop-slide-in-left_var(--duration-slow)_var(--ease-standard)]',
  right:
    'inset-y-0 right-0 w-[min(90vw,24rem)] animate-[shop-slide-in-right_var(--duration-slow)_var(--ease-standard)]',
};

type Props = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Element that opens the sheet (optional when controlled). */
  trigger?: ReactNode;
  title: string;
  closeLabel: string;
  side?: SheetSide;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

/** Drawer / bottom sheet on top of Radix Dialog (focus trap, ESC, aria-modal). */
export function Sheet({
  open,
  onOpenChange,
  trigger,
  title,
  closeLabel,
  side = 'bottom',
  children,
  footer,
  className,
}: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : null}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-primary/40 animate-[shop-fade-in_var(--duration-base)_var(--ease-standard)]" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cn(
            'fixed z-50 flex flex-col bg-surface shadow-lg',
            sideClasses[side],
            className,
          )}
        >
          <div className="flex items-center justify-between gap-4 border-b border-border-subtle px-4 py-3">
            <Dialog.Title className="text-h4">{title}</Dialog.Title>
            <Dialog.Close
              aria-label={closeLabel}
              className="inline-flex size-11 items-center justify-center rounded-md hover:bg-surface-sand"
            >
              <X aria-hidden strokeWidth={1.5} className="size-5" />
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto p-4">{children}</div>
          {footer ? <div className="border-t border-border-subtle p-4">{footer}</div> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
