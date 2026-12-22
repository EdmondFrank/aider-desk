import { request } from 'http';

import { DEFAULT_HOST, resolvePort } from './constants';

export type ServerOptions = {
  port?: string | number;
  host?: string;
  projectDir?: string;
};

export const resolveServer = (opts: ServerOptions): { host: string; port: number } => {
  const portValue = typeof opts.port === 'number' ? opts.port : opts.port ? parseInt(opts.port) : undefined;
  return {
    host: opts.host || DEFAULT_HOST,
    port: resolvePort(portValue),
  };
};

export const resolveProjectDir = (opts: ServerOptions): string => {
  return opts.projectDir || process.cwd();
};

export const fetchJSON = async (
  host: string,
  port: number,
  path: string,
  method: string,
  body?: unknown,
): Promise<{ status: number; data: unknown }> => {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const options = {
      hostname: host,
      port,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
      },
    };

    const req = request(options, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf-8');
        let data: unknown;
        try {
          data = JSON.parse(raw);
        } catch {
          data = raw;
        }
        resolve({ status: res.statusCode || 200, data });
      });
    });

    req.on('error', reject);
    req.setTimeout(300_000, () => {
      req.destroy(new Error('Request timed out'));
    });

    if (payload) {
      req.write(payload);
    }
    req.end();
  });
};

export const checkServerHealth = async (host: string, port: number): Promise<boolean> => {
  try {
    const health = await fetchJSON(host, port, '/api/health', 'GET');
    return health.status === 200 && (health.data as { status?: string }).status === 'ok';
  } catch {
    return false;
  }
};

export const formatApiError = (data: unknown, fallback: string): string => {
  if (typeof data === 'string' && data.trim()) {
    return data;
  }
  if (data && typeof data === 'object') {
    const message = (data as { error?: unknown; message?: unknown }).error ?? (data as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) {
      return message;
    }
    try {
      return JSON.stringify(data);
    } catch {
      return fallback;
    }
  }
  return fallback;
};

export const handleApiFailure = (response: { status: number; data: unknown }, fallback: string): never => {
  process.stderr.write(`Error: ${formatApiError(response.data, `${fallback} (HTTP ${response.status})`)}\n`);
  process.exit(1);
};

export const requireServer = async (host: string, port: number): Promise<void> => {
  const healthy = await checkServerHealth(host, port);
  if (!healthy) {
    process.stderr.write(
      `Error: AiderDesk server is not running on ${host}:${port}. Start it first with 'aiderdesk' or 'aiderdesk start', or use --autostart with 'aiderdesk run'.\n`,
    );
    process.exit(1);
  }
};
