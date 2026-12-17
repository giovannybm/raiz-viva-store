import { cn } from '@/lib/utils';

export interface CardBrandBadgeProps {
  brand: 'VISA' | 'MASTERCARD' | null;
  className?: string;
}

function CardBrandBadge({ brand, className }: CardBrandBadgeProps) {
  if (brand === null) {
    return null;
  }

  if (brand === 'VISA') {
    return (
      <span
        role="img"
        aria-label="Visa"
        data-slot="card-brand-badge"
        data-brand="VISA"
        className={cn(
          'inline-flex h-6 shrink-0 items-center justify-center rounded-[2px] border border-[#C2C8C2] bg-white px-2 select-none',
          className,
        )}
      >
        <svg
          width="34"
          height="11"
          viewBox="0 0 34 11"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <text
            x="17"
            y="9.5"
            textAnchor="middle"
            fill="#1A1F71"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="11"
            fontWeight="800"
            fontStyle="italic"
            letterSpacing="0.5"
          >
            VISA
          </text>
        </svg>
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label="MasterCard"
      data-slot="card-brand-badge"
      data-brand="MASTERCARD"
      className={cn(
        'inline-flex h-6 shrink-0 items-center justify-center rounded-[2px] border border-[#C2C8C2] bg-white px-2 select-none',
        className,
      )}
    >
      <svg
        width="26"
        height="16"
        viewBox="0 0 26 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <circle cx="9.5" cy="8" r="6.5" fill="#EB001B" />
        <circle cx="16.5" cy="8" r="6.5" fill="#F79E1B" fillOpacity="0.9" />
      </svg>
    </span>
  );
}

export { CardBrandBadge };
