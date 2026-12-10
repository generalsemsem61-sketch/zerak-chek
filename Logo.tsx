export function LogoMark({ className = 'size-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="ZERAK GPT logo">
      <defs>
        <linearGradient id="zk-blue" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1b3a8a" />
          <stop offset="100%" stopColor="#0a1a3f" />
        </linearGradient>
        <linearGradient id="zk-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f7df95" />
          <stop offset="55%" stopColor="#e9b949" />
          <stop offset="100%" stopColor="#a5760b" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#zk-blue)" />
      <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="15.25" fill="none" stroke="url(#zk-gold)" strokeWidth="1.5" opacity="0.75" />
      <path
        d="M18 20h28L22 44h24"
        fill="none"
        stroke="url(#zk-gold)"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="46" cy="20" r="3" fill="#6fb6ff" />
      <circle cx="18" cy="44" r="3" fill="#6fb6ff" />
    </svg>
  );
}

export default function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      {!compact && (
        <div className="leading-tight">
          <div className="font-display text-base font-bold tracking-tight">
            <span className="gold-gradient-text">ZERAK</span>{' '}
            <span className="text-fg">GPT</span>
          </div>
          <div className="text-[11px] text-muted">Free AI platform</div>
        </div>
      )}
    </div>
  );
}
