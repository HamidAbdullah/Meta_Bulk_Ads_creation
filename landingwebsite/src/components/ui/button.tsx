import Link from 'next/link';
import { cn } from './cn';

const variants = {
  primary:
    'relative overflow-hidden bg-primary text-primary-foreground btn-glow hover:brightness-110 active:scale-[0.98]',
  secondary:
    'glass text-foreground shadow-sm hover:bg-secondary/80 active:scale-[0.98]',
  ghost:
    'text-muted-foreground hover:bg-secondary/60 hover:text-foreground active:scale-[0.98]',
  outline:
    'border border-border/80 bg-transparent hover:border-primary/40 hover:bg-primary/5 active:scale-[0.98]',
  glow:
    'relative overflow-hidden border border-white/20 bg-white/10 text-white backdrop-blur-sm hover:bg-white/20 active:scale-[0.98]',
} as const;

const sizes = {
  sm: 'h-9 min-h-9 px-4 text-sm',
  md: 'h-11 min-h-11 px-5 text-sm',
  lg: 'h-12 min-h-12 px-7 text-base',
} as const;

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  href?: string;
  external?: boolean;
  pill?: boolean;
};

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  href,
  external,
  pill = false,
  children,
  ...props
}: ButtonProps) {
  const classes = cn(
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold transition-all duration-200',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    'disabled:pointer-events-none disabled:opacity-50',
    pill ? 'rounded-full' : 'rounded-xl',
    variants[variant],
    sizes[size],
    variant === 'primary' && 'group',
    className,
  );

  const content = (
    <>
      {variant === 'primary' ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full"
        />
      ) : null}
      <span className="relative inline-flex items-center justify-center gap-2">{children}</span>
    </>
  );

  if (href) {
    if (external) {
      return (
        <a href={href} className={classes} target="_blank" rel="noopener noreferrer">
          {content}
        </a>
      );
    }
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }

  return (
    <button type="button" className={classes} {...props}>
      {content}
    </button>
  );
}
