'use client';

export function AuroraBackground() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="aurora-orb -left-32 top-0 h-[420px] w-[420px] bg-primary/30" />
      <div
        className="aurora-orb right-0 top-1/4 h-[360px] w-[360px] bg-violet-500/25"
        style={{ animationDelay: '-4s' }}
      />
      <div
        className="aurora-orb bottom-0 left-1/3 h-[300px] w-[300px] bg-cyan-400/20"
        style={{ animationDelay: '-8s' }}
      />
      <div className="noise-overlay absolute inset-0 opacity-50" />
    </div>
  );
}
