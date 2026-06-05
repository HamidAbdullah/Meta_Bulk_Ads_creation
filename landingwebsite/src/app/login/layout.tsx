import { createMetadata } from '@/lib/seo';

export const metadata = createMetadata({
  title: 'Login',
  description: 'Sign in to Meta Ad Studio',
  path: '/login',
  noIndex: true,
});

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
