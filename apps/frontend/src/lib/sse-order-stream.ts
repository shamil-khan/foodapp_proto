import { API_BASE_URL } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';
import { logger } from '@/logger';

export interface OrderStreamFrame {
  readonly eventId?: string;
  readonly eventType: string;
  readonly data: Record<string, unknown>;
}

function parseSseLine(
  line: string,
  acc: {
    eventId: string;
    eventType: string;
    dataStr: string;
  },
): void {
  if (line.startsWith('id:')) {
    acc.eventId = line.slice(3).trim();
  } else if (line.startsWith('event:')) {
    acc.eventType = line.slice(6).trim();
  } else if (line.startsWith('data:')) {
    acc.dataStr += line.slice(5).trim();
  }
}

function parseSseBlock(block: string): {
  eventId: string;
  frame: OrderStreamFrame | null;
} {
  const acc = {
    eventId: '',
    eventType: 'message',
    dataStr: '',
  };
  for (const line of block.split('\n')) {
    parseSseLine(line, acc);
  }
  if (!acc.dataStr) {
    return {
      eventId: acc.eventId,
      frame: null,
    };
  }
  try {
    const parsed = JSON.parse(acc.dataStr) as Record<string, unknown>;
    return {
      eventId: acc.eventId,
      frame: {
        eventId: acc.eventId || undefined,
        eventType: acc.eventType,
        data: parsed,
      },
    };
  } catch {
    return {
      eventId: acc.eventId,
      frame: null,
    };
  }
}

function drainSseBuffer(
  buffer: string,
  onEvent: (frame: OrderStreamFrame) => void,
  onEventId: (id: string) => void,
): string {
  const blocks = buffer.split('\n\n');
  const remainder = blocks.pop() ?? '';
  for (const block of blocks) {
    if (!block.trim() || block.startsWith(':')) continue;
    const { eventId, frame } = parseSseBlock(block);
    if (eventId) onEventId(eventId);
    if (frame) onEvent(frame);
  }
  return remainder;
}

async function consumeSseResponse(params: {
  readonly response: Response;
  readonly signal: AbortSignal;
  readonly onEvent: (frame: OrderStreamFrame) => void;
  readonly onEventId: (id: string) => void;
}): Promise<void> {
  if (!params.response.body) return;
  const reader = params.response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (!params.signal.aborted) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer = drainSseBuffer(
      buffer +
        decoder.decode(value, {
          stream: true,
        }),
      params.onEvent,
      params.onEventId,
    );
  }
}

async function openSseStream(orderId: string, lastEventId: string, signal: AbortSignal) {
  const session = authStore.getSession();
  const headers: Record<string, string> = {
    Accept: 'text/event-stream',
  };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  if (lastEventId) headers['Last-Event-ID'] = lastEventId;

  const response = await fetch(`${API_BASE_URL}/api/orders/${orderId}/stream`, {
    headers,
    signal,
  });
  if (!response.ok || !response.body) {
    throw new Error(`SSE stream HTTP ${response.status}`);
  }
  return response;
}

export function subscribeOrderStream(params: {
  readonly orderId: string;
  readonly onEvent: (frame: OrderStreamFrame) => void;
  readonly onStatusChange?: (connected: boolean) => void;
}): () => void {
  const controller = new AbortController();
  let lastEventId = '';
  let retryDelayMs = 1500;

  async function connectLoop() {
    while (!controller.signal.aborted) {
      try {
        const response = await openSseStream(params.orderId, lastEventId, controller.signal);
        params.onStatusChange?.(true);
        retryDelayMs = 1500;
        await consumeSseResponse({
          response,
          signal: controller.signal,
          onEvent: params.onEvent,
          onEventId: (id) => {
            lastEventId = id;
          },
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        params.onStatusChange?.(false);
        logger.debug('Order SSE stream reconnecting in {delay}ms', {
          delay: retryDelayMs,
          error: err instanceof Error ? err.message : String(err),
        });
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        retryDelayMs = Math.min(retryDelayMs * 2, 15_000);
      }
    }
  }

  void connectLoop();
  return () => controller.abort();
}
