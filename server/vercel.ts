import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './app.ts';

// Disable Vercel's automatic body parser so Express JSON parsing and Multer multipart uploads receive the raw stream
export const config = {
  api: {
    bodyParser: false,
  },
  maxDuration: 60,
};

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, 'http://localhost');

  // Restore original /api/<path> forwarded by vercel.json rewrite
  const forwardedPath = parsed.searchParams.get('__path');
  if (forwardedPath !== null) {
    parsed.searchParams.delete('__path');
    const qs = parsed.searchParams.toString();
    req.url = `/api/${forwardedPath.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
  } else if (parsed.pathname === '/api/index' || parsed.pathname === '/api') {
    const reqWithOrig = req as IncomingMessage & { originalUrl?: string };
    const originalHeader =
      (req.headers['x-vercel-original-path'] as string | undefined) ||
      (req.headers['x-forwarded-uri'] as string | undefined) ||
      (req.headers['x-invoke-path'] as string | undefined) ||
      reqWithOrig.originalUrl;
    if (originalHeader && originalHeader.startsWith('/api/') && originalHeader !== '/api/index') {
      req.url = originalHeader;
    }
  } else if (!parsed.pathname.startsWith('/api')) {
    req.url = `/api${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
  }

  return app(req, res);
}
