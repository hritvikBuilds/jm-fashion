import Link from "next/link";

interface BrandLogoProps {
  compact?: boolean;
  href?: string;
}

export function BrandLogo({ compact = false, href = "/" }: BrandLogoProps) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-3 group rounded-lg focus:outline-none"
      aria-label="JM Fashion Clothing Home"
    >
      <div className="relative flex items-center justify-center w-10 h-10 rounded-lg bg-sand border border-espresso/15 transition-colors duration-150 group-hover:border-espresso/35">
        <svg
          viewBox="0 0 64 52"
          className="w-7 h-6 text-espresso"
          fill="none"
          aria-hidden="true"
        >
          <text
            x="6"
            y="36"
            fill="currentColor"
            fontFamily="Georgia, serif"
            fontWeight="700"
            fontSize="32"
            letterSpacing="-1"
          >
            JM
          </text>
          <path
            d="M28 38C36 24 47 19 59 23"
            stroke="#3D2516"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <div className="flex flex-col leading-none">
        <span className="font-serif text-xl sm:text-[22px] font-semibold text-espresso">
          JM Fashion
        </span>
        {!compact && (
          <span className="mt-0.5 text-xs text-cocoa">
            Clothing, Gurugram
          </span>
        )}
      </div>
    </Link>
  );
}
