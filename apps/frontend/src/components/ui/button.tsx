import * as React from 'react';
import { Slot as SlotPrimitive } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[2px] text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 cursor-pointer",
  {
    variants: {
      variant: {
        default: 'bg-[#192F23] text-white hover:bg-[#2F4538]',
        outline:
          'border border-[#C2C8C2] bg-white text-[#1B1C1B] hover:bg-[#F5F3F1]',
        secondary: 'bg-[#F5F3F1] text-[#1B1C1B] hover:bg-[#EFEEEB]',
        ghost: 'text-[#1B1C1B] hover:bg-[#F5F3F1] hover:text-[#192F23]',
        destructive: 'bg-[#BA1A1A] text-white hover:bg-[#93000A]',
        link: 'text-[#192F23] underline-offset-4 hover:underline',
      },
      size: {
        default: 'min-h-[44px] lg:min-h-10 px-4 py-2',
        sm: 'min-h-[44px] lg:min-h-8 px-3 text-xs',
        lg: 'min-h-[44px] lg:min-h-11 px-6',
        icon: 'min-h-[44px] min-w-[44px] lg:min-h-9 lg:min-w-9 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ComponentProps<'button'>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? SlotPrimitive.Root : 'button';

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
