import * as React from 'react';
import { cn } from '@/lib/utils';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex min-h-[44px] lg:min-h-10 w-full rounded-[2px] border border-[#C2C8C2] bg-white px-3 py-2 text-base md:text-sm font-medium text-[#1B1C1B] placeholder:font-normal placeholder:text-[#8C938E] transition-colors duration-150 file:border-0 file:bg-transparent file:text-sm file:font-semibold file:text-[#1B1C1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
