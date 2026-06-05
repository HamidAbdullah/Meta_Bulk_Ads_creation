'use client';

import { motion } from 'framer-motion';
import { cn } from '@/components/ui/cn';

type SectionHeaderProps = {
  label?: string;
  title: React.ReactNode;
  description?: string;
  align?: 'center' | 'left';
  className?: string;
};

export function SectionHeader({
  label,
  title,
  description,
  align = 'center',
  className,
}: SectionHeaderProps) {
  const centered = align === 'center';

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5 }}
      className={cn('max-w-3xl', centered && 'mx-auto text-center', className)}
    >
      {label ? <span className="section-label">{label}</span> : null}
      <h2
        className={cn(
          'text-3xl font-bold tracking-tight sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]',
          label && 'mt-5',
        )}
      >
        {title}
      </h2>
      {description ? (
        <p
          className={cn(
            'mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg',
            centered && 'mx-auto max-w-2xl',
          )}
        >
          {description}
        </p>
      ) : null}
    </motion.div>
  );
}
