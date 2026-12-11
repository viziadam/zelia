'use client';

import * as RadixAccordion from '@radix-ui/react-accordion';
import { Minus, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type AccordionItemData = { id: string; title: ReactNode; content: ReactNode };

type Props = {
  items: AccordionItemData[];
  defaultOpen?: string[];
  className?: string;
  /** Heading level of the panel titles; keep it one below the section heading (no skipped levels). */
  headingLevel?: 2 | 3;
};

/** Disclosure panels (product description, specs, filters). Radix sets aria-expanded and keyboard support. */
export function Accordion({ items, defaultOpen = [], className, headingLevel = 3 }: Props) {
  const Heading = `h${headingLevel}` as const;
  return (
    <RadixAccordion.Root
      type="multiple"
      defaultValue={defaultOpen}
      className={cn('border-t border-border-subtle', className)}
    >
      {items.map((item) => (
        <RadixAccordion.Item
          key={item.id}
          value={item.id}
          className="group border-b border-border-subtle"
        >
          <RadixAccordion.Header asChild>
            <Heading className="text-h4">
              <RadixAccordion.Trigger className="flex min-h-12 w-full items-center justify-between gap-4 py-3 text-left">
                <span>{item.title}</span>
                <Plus
                  aria-hidden
                  strokeWidth={1.5}
                  className="size-5 shrink-0 group-data-[state=open]:hidden"
                />
                <Minus
                  aria-hidden
                  strokeWidth={1.5}
                  className="hidden size-5 shrink-0 group-data-[state=open]:block"
                />
              </RadixAccordion.Trigger>
            </Heading>
          </RadixAccordion.Header>
          <RadixAccordion.Content className="overflow-hidden data-[state=closed]:animate-[shop-accordion-up_var(--duration-base)_var(--ease-standard)] data-[state=open]:animate-[shop-accordion-down_var(--duration-base)_var(--ease-standard)]">
            <div className="pb-4 text-body-sm text-text">{item.content}</div>
          </RadixAccordion.Content>
        </RadixAccordion.Item>
      ))}
    </RadixAccordion.Root>
  );
}
