import Link from "next/link";

interface BrandLogoProps {
  compact?: boolean;
  href?: string;
}

export function BrandLogo({ compact = false, href = "/" }: BrandLogoProps) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2 sm:gap-3 group rounded-lg focus:outline-none min-w-0 shrink-0"
      aria-label="JM Fashion Clothing Home"
    >
      <div className="relative flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-lg bg-sand border border-espresso/15 transition-colors duration-150 group-hover:border-espresso/35">
        <svg
          viewBox="0 0 68 52"
          className="w-6 h-5 sm:w-7 sm:h-6 text-espresso shrink-0"
          fill="none"
          aria-hidden="true"
        >
          <text
            x="6"
            y="35"
            fill="currentColor"
            fontFamily="Georgia, serif"
            fontWeight="700"
            fontSize="29"
            letterSpacing="-1"
          >
            JM
          </text>
          <path
            d="M28 37C36 24 47 19 60 23"
            stroke="#3D2516"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <div className="flex flex-col leading-none min-w-0">
        <span className="font-serif text-[17px] sm:text-[22px] font-semibold text-espresso whitespace-nowrap">
          JM Fashion
        </span>
        {!compact && (
          <span className="mt-0.5 text-[11px] sm:text-xs text-cocoa whitespace-nowrap">
            Clothing, Gurugram
          </span>
        )}
      </div>
    </Link>
  );
}
