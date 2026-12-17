import * as React from 'react';
import { Slot as SlotPrimitive } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center justify-center rounded-[2px] border px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.06em] leading-[1.4] whitespace-nowrap shrink-0 gap-1 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-[#192F23] text-white',
        secondary: 'border-transparent bg-[#F5F3F1] text-[#1B1C1B]',
        outline: 'border-[#C2C8C2] bg-white text-[#1B1C1B]',
        destructive: 'border-transparent bg-[#FFDAD6] text-[#93000A]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.ComponentProps<'span'>,
    VariantProps<typeof badgeVariants> {
  asChild?: boolean;
}

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: BadgeProps) {
  const Comp = asChild ? SlotPrimitive.Root : 'span';

  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
