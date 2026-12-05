import type { RequestContext } from '@/core/application/authorization';

export interface ScopedServiceHandle<TService> {
  readonly service: TService;
  dispose(): Promise<void>;
}

export type ScopedFactory<TService> = (request: RequestContext) => ScopedServiceHandle<TService>;
