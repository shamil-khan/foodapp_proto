import { Toaster } from '@/components/ui/sonner';

// Project wrapper around shadcn Sonner configuring bottom-right placement and 10s auto-dismiss
export function AppToaster() {
  return <Toaster theme='system' position='bottom-right' duration={3_000} richColors closeButton />;
}
