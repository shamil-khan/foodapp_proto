import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, UtensilsCrossed } from 'lucide-react';
import { BrandRegistrationForm } from '@/features/onboarding/components/brand-registration-form';

export const Route = createFileRoute('/register-brand')({
  component: RegisterBrandPage,
});

function RegisterBrandPage() {
  return (
    <div className='min-h-dvh bg-background text-foreground'>
      <header className='sticky top-0 z-20 border-border/70 border-b bg-background/95 backdrop-blur'>
        <div className='mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3'>
          <Link to='/' className='flex items-center gap-2 font-bold text-sm'>
            <UtensilsCrossed className='size-4 text-primary' />
            <span>FoodApp for Partners</span>
          </Link>
          <Link
            to='/'
            className='inline-flex items-center gap-1.5 text-muted-foreground text-xs transition-colors hover:text-foreground'>
            <ArrowLeft className='size-3.5' />
            <span>Back to Directory</span>
          </Link>
        </div>
      </header>

      <main className='mx-auto max-w-5xl space-y-6 px-4 py-6'>
        <div>
          <h1 className='font-bold text-2xl'>Register Your Food Brand</h1>
          <p className='text-muted-foreground text-sm'>
            Set up your owner account, choose your regional plan, review your legal agreement
            inline, and verify via OTP.
          </p>
        </div>

        <BrandRegistrationForm />
      </main>
    </div>
  );
}
