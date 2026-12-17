export class ValidationError extends Error {
  readonly field: string | undefined;
  readonly value: unknown;

  constructor(message: string, field?: string, value?: unknown) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
    this.value = value;
  }
}

export type SecurityRule =
  | 'TARGET_SCHEME'
  | 'TARGET_CREDENTIALS'
  | 'TARGET_NOT_LOOPBACK'
  | 'TARGET_DNS_NOT_LOOPBACK'
  | 'TARGET_DNS_FAILED'
  | 'TARGET_INVALID_URL'
  | 'PATH_TRAVERSAL'
  | 'NON_INTERACTIVE';

export class SecurityError extends Error {
  readonly rule: SecurityRule;
  readonly target: string | undefined;

  constructor(message: string, rule: SecurityRule, target?: string) {
    super(message);
    this.name = 'SecurityError';
    this.rule = rule;
    this.target = target;
  }
}

export class ConfigError extends Error {
  readonly file: string | undefined;

  constructor(message: string, file?: string) {
    super(message);
    this.name = 'ConfigError';
    this.file = file;
  }
}

/** The human answered anything but "yes" at the approval prompt. */
export class ApprovalDeclinedError extends Error {
  constructor() {
    super('Policy not approved');
    this.name = 'ApprovalDeclinedError';
  }
}
