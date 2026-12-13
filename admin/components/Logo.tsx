/** Logo LBX HOBBY — dựng lại từ components/brand/Logo.jsx (figma node 2:3). */
export function Logo({ className = "", text1 = "LBX", text2 = "HOBBY", textClassName = "" }: { className?: string; text1?: string; text2?: string; textClassName?: string }) {
  return (
    <div className={`flex w-fit shrink-0 items-center gap-0.5 ${className}`} aria-label="LBX HOBBY">
      <div className="relative h-10 w-12 shrink-0 overflow-hidden">
        <svg width="48" height="38" viewBox="0 0 48 38" className="absolute left-0 top-0.5 text-brand" aria-hidden>
          <path d="M0 0L16 0L24 18L32 0L48 0L27 38L21 38Z" fill="currentColor" />
        </svg>
        <svg width="14" height="27" viewBox="0 0 14 27" className="absolute left-2.5 top-[9px] text-[rgb(30,63,208)]" aria-hidden>
          <path d="M0 0L7 0L14 16L14 27Z" fill="currentColor" />
        </svg>
        <svg width="14" height="27" viewBox="0 0 14 27" className="absolute left-6 top-[9px] text-[rgb(17,24,39)]" aria-hidden>
          <path d="M14 0L7 0L0 16L0 27Z" fill="currentColor" />
        </svg>
      </div>
      <div className={`flex flex-col items-start self-stretch ${textClassName}`}>
        <span className="whitespace-nowrap text-[22px] font-black leading-none text-ink-900">{text1}</span>
        <span className="rounded-[3px] bg-ink-900 px-1.5 text-[15px] font-black leading-none text-hobby">{text2}</span>
      </div>
    </div>
  );
}
