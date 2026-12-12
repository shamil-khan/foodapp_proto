import { createRoot } from 'react-dom/client';
import { App } from '@/App';
import { authStore } from '@/lib/auth-store';
import { customerBasketStore } from '@/lib/customer-basket-store';
import { customerPreferencesStore } from '@/lib/idb-customer-store';
import '@/index.css';

async function bootstrap() {
  await Promise.all([
    authStore.hydrate(),
    customerBasketStore.hydrate(),
    customerPreferencesStore.hydrateAndResolveLocation(),
  ]);

  const rootElement = document.getElementById('root');
  if (!rootElement) {
    throw new Error('Root element #root not found');
  }

  createRoot(rootElement).render(<App />);
}

void bootstrap();
