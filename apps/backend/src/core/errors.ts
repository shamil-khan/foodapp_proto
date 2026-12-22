// Structured codes for non-domain infrastructure, DI composition, and CQRS wiring failures
export type InfrastructureErrorCode =
  | 'DUPLICATE_COMMAND_HANDLER'
  | 'DUPLICATE_QUERY_HANDLER'
  | 'UNREGISTERED_COMMAND_HANDLER'
  | 'UNREGISTERED_QUERY_HANDLER'
  | 'DUPLICATE_DI_TOKEN'
  | 'CONTAINER_NOT_INITIALIZED';

// Base error class for technical, wiring, and infrastructure failures (distinct from business DomainError)
export class InfrastructureError extends Error {
  public readonly code: InfrastructureErrorCode;
  public readonly statusCode: number;

  constructor(code: InfrastructureErrorCode, message: string, statusCode = 500) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.name = 'InfrastructureError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// Specialized startup/bootstrap error thrown when bounded-context modules collide or misconfigure DI/CQRS
export class CoreConfigurationError extends InfrastructureError {
  constructor(code: InfrastructureErrorCode, message: string) {
    super(code, message, 500);
    this.name = 'CoreConfigurationError';
  }
}
