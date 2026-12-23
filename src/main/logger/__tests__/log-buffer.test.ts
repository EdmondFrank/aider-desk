import { describe, expect, it } from 'vitest';
import { SystemLogEntry } from '@common/types';

import { LogBuffer } from '../log-buffer';

describe('LogBuffer', () => {
  it('sanitizes circular metadata before persisting and returning the log entry', async () => {
    const logBuffer = new LogBuffer();
    await logBuffer.init();

    const metadata: Record<string, unknown> = { source: 'test' };
    metadata.self = metadata;
    const entry: SystemLogEntry = {
      timestamp: '2026-07-24T00:00:00.000Z',
      level: 'error',
      message: 'Circular metadata',
      metadata,
    };

    try {
      expect(() => logBuffer.add(entry)).not.toThrow();
      expect(entry.metadata).toEqual({ source: 'test', self: '[Circular]' });
      expect(() => JSON.stringify(entry.metadata)).not.toThrow();
      expect(logBuffer.getPaged().logs[0].metadata).toEqual({ source: 'test', self: '[Circular]' });
    } finally {
      logBuffer.close();
    }
  });

  it('drops the oldest entries once the row cap is exceeded', async () => {
    const logBuffer = new LogBuffer(5);
    await logBuffer.init();

    const ids: number[] = [];
    try {
      for (let index = 0; index < 12; index += 1) {
        const id = logBuffer.add({
          timestamp: '2026-07-24T00:00:00.000Z',
          level: 'info',
          message: `Log ${index}`,
        });
        ids.push(id as number);
      }

      const { logs, hasMore } = logBuffer.getPaged(undefined, 100);
      expect(hasMore).toBe(false);
      expect(logs).toHaveLength(5);
      expect(logs.map((log) => log.message)).toEqual(['Log 7', 'Log 8', 'Log 9', 'Log 10', 'Log 11']);
      expect(ids).toHaveLength(12);
    } finally {
      logBuffer.close();
    }
  });
});
