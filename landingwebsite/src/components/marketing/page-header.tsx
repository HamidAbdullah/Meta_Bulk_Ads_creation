import { AuroraBackground } from '@/components/marketing/aurora-background';

export function PageHeader({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <section className="relative overflow-hidden border-b border-border/60 pt-28 pb-14 sm:pt-32 sm:pb-16">
      <AuroraBackground />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <h1 className="max-w-3xl text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
    </section>
  );
}
