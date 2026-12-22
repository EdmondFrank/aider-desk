export type ModelFallbackConfig = {
  enabled: boolean;
  fallbackModelId: string;
  customErrorCodes: string[];
  customErrorPatterns: string[];
};

export type ModelSelection = {
  providerId: string;
  modelId: string;
};

export const DEFAULT_MODEL_FALLBACK_CONFIG: ModelFallbackConfig = {
  enabled: true,
  fallbackModelId: '',
  customErrorCodes: [],
  customErrorPatterns: [],
};

const QUOTA_CODES = new Set([
  'entitlement_error',
  'insufficient_quota',
  'quota_exceeded',
  'rate_limit_exceeded',
  'rate_limit_error',
  'resource_exhausted',
]);

const QUOTA_MESSAGE_PATTERN =
  /\b(?:quota|rate.?limit|usage.?limit|request.?limit|token.?limit|insufficient\s+(?:credits?|balance)|credits?\s+exhausted|resource\s+exhausted|billing\s+(?:hard\s+)?limit|entitlement|subscribed|subscription)/i;

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const hasQuotaCode = (value: unknown): boolean =>
  typeof value === 'string' && QUOTA_CODES.has(value.toLowerCase());

const hasQuotaMessage = (value: unknown): boolean =>
  typeof value === 'string' && QUOTA_MESSAGE_PATTERN.test(value);

const hasCustomCode = (value: unknown, codes: ReadonlySet<string>): boolean =>
  typeof value === 'string' && codes.has(value.toLowerCase());

const hasCustomMessage = (value: unknown, patterns: readonly RegExp[]): boolean =>
  typeof value === 'string' && patterns.some((pattern) => pattern.test(value));

const compileErrorPatterns = (patterns: readonly string[]): RegExp[] =>
  patterns.flatMap((pattern) => {
    try {
      return [new RegExp(pattern, 'i')];
    } catch {
      return [];
    }
  });

const warnParseIssue = (value: unknown, onWarning: ((message: string) => void) | undefined, message: string): void => {
  if (onWarning) {
    onWarning(`${message} Received: ${JSON.stringify(value)}`);
  }
};

export const parseModelSelection = (value: unknown): ModelSelection | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  const separatorIndex = trimmed.indexOf('/');
  if (separatorIndex <= 0 || separatorIndex === trimmed.length - 1) {
    return null;
  }
  const providerId = trimmed.slice(0, separatorIndex).trim();
  const modelId = trimmed.slice(separatorIndex + 1).trim();
  if (!providerId || !modelId) {
    return null;
  }
  return { providerId, modelId };
};

export const parseModelFallbackConfig = (value: unknown, onWarning?: (message: string) => void): ModelFallbackConfig => {
  const data = asRecord(value);
  if (!data) {
    warnParseIssue(value, onWarning, 'Model Fallback configuration must be an object; using defaults.');
    return { ...DEFAULT_MODEL_FALLBACK_CONFIG };
  }

  let enabled = DEFAULT_MODEL_FALLBACK_CONFIG.enabled;
  if (data.enabled !== undefined && data.enabled !== null) {
    if (typeof data.enabled === 'boolean') {
      enabled = data.enabled;
    } else {
      warnParseIssue(data.enabled, onWarning, 'Invalid Model Fallback configuration: enabled must be a boolean; using default.');
    }
  }

  let fallbackModelId = DEFAULT_MODEL_FALLBACK_CONFIG.fallbackModelId;
  if (data.fallbackModelId !== undefined && data.fallbackModelId !== null) {
    const parsed = parseModelSelection(data.fallbackModelId);
    if (parsed) {
      fallbackModelId = `${parsed.providerId}/${parsed.modelId}`;
    } else {
      warnParseIssue(data.fallbackModelId, onWarning, 'Invalid Model Fallback configuration: ignoring unsupported fallbackModelId.');
    }
  }

  const customErrorCodes = [
    ...new Set(
      (Array.isArray(data.customErrorCodes) ? data.customErrorCodes : [])
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter((item) => item !== '')
        .map((code) => code.toLowerCase()),
    ),
  ];
  if (data.customErrorCodes !== undefined && data.customErrorCodes !== null) {
    if (!Array.isArray(data.customErrorCodes) || data.customErrorCodes.some((item) => typeof item !== 'string')) {
      warnParseIssue(data.customErrorCodes, onWarning, 'Invalid Model Fallback configuration: ignoring non-string customErrorCodes entries.');
    }
  }

  const customErrorPatterns: string[] = [];
  if (Array.isArray(data.customErrorPatterns)) {
    for (const item of data.customErrorPatterns) {
      if (typeof item !== 'string') {
        warnParseIssue(item, onWarning, 'Invalid Model Fallback configuration: ignoring non-string customErrorPatterns entry.');
        continue;
      }
      const pattern = item.trim();
      if (pattern === '') {
        continue;
      }
      try {
        new RegExp(pattern);
        customErrorPatterns.push(pattern);
      } catch {
        warnParseIssue(pattern, onWarning, 'Invalid Model Fallback configuration: ignoring invalid customErrorPatterns regular expression.');
      }
    }
  } else if (data.customErrorPatterns !== undefined && data.customErrorPatterns !== null) {
    warnParseIssue(data.customErrorPatterns, onWarning, 'Invalid Model Fallback configuration: customErrorPatterns must be an array of strings; ignoring.');
  }

  return { enabled, fallbackModelId, customErrorCodes, customErrorPatterns };
};

export const shouldTriggerFallback = (error: unknown, config: ModelFallbackConfig): boolean => {
  const customCodes = new Set(config.customErrorCodes.map((code) => code.toLowerCase()));
  const customPatterns = compileErrorPatterns(config.customErrorPatterns);

  const seen = new Set<unknown>();
  const pending: unknown[] = [error];

  while (pending.length > 0 && seen.size < 16) {
    const current = pending.pop();
    const record = asRecord(current);
    if (!record || seen.has(current)) {
      continue;
    }
    seen.add(current);

    if (
      record.statusCode === 429 ||
      hasQuotaCode(record.code) ||
      hasQuotaCode(record.type) ||
      hasCustomCode(record.code, customCodes) ||
      hasCustomCode(record.type, customCodes) ||
      hasQuotaMessage(record.message) ||
      hasCustomMessage(record.message, customPatterns)
    ) {
      return true;
    }

    pending.push(record.lastError, record.cause, record.error, record.data);

    if (typeof record.responseBody === 'string') {
      if (hasQuotaMessage(record.responseBody) || hasCustomMessage(record.responseBody, customPatterns)) {
        return true;
      }
      try {
        pending.push(JSON.parse(record.responseBody));
      } catch {
        // Ignore non-JSON response bodies
      }
    }
  }

  return false;
};
