import { Button } from '@/components/ui/button';
import { IS_DEV_DEBUG, wipeBrowserDebugState } from '@/lib/dev-env';

export function DevWipeButton(props: { readonly label?: string; readonly className?: string }) {
  if (!IS_DEV_DEBUG) return null;

  return (
    <Button
      variant='ghost'
      size='xs'
      className={props.className ?? 'w-full text-destructive hover:bg-destructive/10'}
      onPress={() => void wipeBrowserDebugState()}>
      {props.label ?? 'Dev: Wipe Browser Storage, IndexedDB & Cookies (Go Home)'}
    </Button>
  );
}
