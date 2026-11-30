import { Check } from 'lucide-react';
import { DropdownMenu as Menu } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const DropdownMenu = Menu.Root;
export const DropdownMenuTrigger = Menu.Trigger;
export const DropdownMenuRadioGroup = Menu.RadioGroup;

export function DropdownMenuContent({ className, ...props }: ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <Menu.Content
        sideOffset={4}
        collisionPadding={8}
        className={cn(
          'z-50 min-w-44 animate-fade-in rounded-md border border-line bg-overlay p-1 text-ink shadow-pop',
          className,
        )}
        {...props}
      />
    </Menu.Portal>
  );
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof Menu.Label>) {
  return <Menu.Label className={cn('px-2 py-1 text-xs text-ink-3', className)} {...props} />;
}

export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof Menu.RadioItem>) {
  return (
    <Menu.RadioItem
      className={cn(
        'relative flex h-8 items-center rounded-sm pr-2 pl-7 text-sm outline-none select-none data-[highlighted]:bg-surface-2',
        className,
      )}
      {...props}
    >
      <Menu.ItemIndicator className="absolute left-2">
        <Check className="size-3.5" />
      </Menu.ItemIndicator>
      {children}
    </Menu.RadioItem>
  );
}
