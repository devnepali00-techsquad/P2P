interface LogoProps {
  className?: string;
  showWordmark?: boolean;
}

export function Logo({ className = '', showWordmark = true }: LogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="28"
          height="28"
          rx="7"
          className="fill-[#635BFF] dark:fill-[#8B80FF]"
        />
        {/* Interlocking geometric link + directional drop arrow */}
        <path
          d="M9.75 15.25L14 19.5L18.25 15.25"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M14 8.5V19"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M7.5 11.5V10C7.5 8.61929 8.61929 7.5 10 7.5H11.5"
          stroke="white"
          strokeOpacity="0.65"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M20.5 16.5V18C20.5 19.3807 19.3807 20.5 18 20.5H16.5"
          stroke="white"
          strokeOpacity="0.65"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <span className="font-display text-[17px] font-bold tracking-tight text-[#111827] dark:text-[#FAFAFA]">
          DropLink
        </span>
      )}
    </span>
  );
}
