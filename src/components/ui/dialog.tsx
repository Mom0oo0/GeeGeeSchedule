import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;

/** Bottom sheet on phones, used for details that are a popover on larger screens. */
export function SheetContent({
  className,
  children,
  closeLabel,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & { closeLabel: string; children: ReactNode }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/40" />
      <DialogPrimitive.Content
        className={cn(
          'fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] animate-sheet-in overflow-y-auto rounded-t-xl border-t border-line bg-overlay px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-ink shadow-pop outline-none',
          className,
        )}
        {...props}
      >
        <div aria-hidden className="mx-auto mb-3 h-1 w-9 rounded-full bg-line-strong" />
        {children}
        <DialogPrimitive.Close
          aria-label={closeLabel}
          className="absolute top-2.5 right-2.5 grid size-9 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
