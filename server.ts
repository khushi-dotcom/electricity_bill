import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const MAX_DECODED_BYTES = 10 * 1024 * 1024; // 10 MB

interface ExtractedBillResult {
  unitsConsumed: number | null;
  payableAmount: number | null;
  totalBillAmount: number | null;
  currentMonthBill: number | null;
  billMonth: string | null;
  billPeriod: string | null;
  caNumber: string | null;
  provider: string | null;
}

function sanitizeNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/[₹,\s]/g, '');
    const parsed = Number(cleaned);
    if (cleaned !== '' && Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return null;
}

function sanitizeString(value: unknown, maxLen = 80): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function createServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '15mb' }));

  app.post('/api/extract-bill', async (req, res) => {
    try {
      const { fileData, mimeType } = req.body ?? {};

      if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: 'Unsupported file type. Please upload a PDF, PNG, JPG, or WebP bill.',
        });
        return;
      }

      if (typeof fileData !== 'string' || fileData.trim().length === 0) {
        res.status(400).json({ error: 'Missing uploaded bill file data.' });
        return;
      }

      // Strip data URL prefix if present and validate base64 size
      const base64Body = fileData.includes(',') ? fileData.split(',')[1] : fileData;
      const estimatedBytes = Math.ceil((base64Body.length * 3) / 4);
      if (estimatedBytes > MAX_DECODED_BYTES) {
        res.status(413).json({
          error: 'File is too large. Please upload a bill smaller than 10 MB.',
        });
        return;
      }

      const ai = getGeminiClient();

      const prompt = [
        'Extract electricity bill values from this document (commonly an Adani Electricity Mumbai residential bill, or another Indian electricity utility bill).',
        'Return strict JSON with these fields:',
        '- unitsConsumed: Total Units Consumed (kWh) for the current billing cycle (e.g., from "Units Consumed" in the top summary bar or "Energy Consumption -> Consumption" in Meter Details). Return a plain number.',
        '- payableAmount: The primary rounded bill amount payable by due date shown prominently in the top summary / QR payment box (e.g., "₹7680.00" under CA NO). Return a plain number.',
        '- totalBillAmount: The exact "Total bill amount (A+B+C)" from the bill calculation breakdown table (e.g., 7689.39), if shown. Return a plain number or null.',
        '- currentMonthBill: The "Current Month Bill" or "(A) Current month\'s bill amount" (e.g., 7691.19), if shown. Return a plain number or null.',
        '- billMonth: Human-readable billing month and year, e.g., convert "OCT-26" to "October 2026". If not found, return null.',
        '- billPeriod: Billing period date range as shown (e.g., "08-10-2026 - 06-11-2026"), or null.',
        '- caNumber: Consumer Account / CA Number (e.g., "101935859"), or null.',
        '- provider: Utility provider name (e.g., "Adani Electricity"), or null.',
        'If a field cannot be read reliably from the document, return null for that field rather than guessing.',
      ].join('\n');

      const callExtract = async (model: string) => {
        const config: Record<string, unknown> = {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              unitsConsumed: {
                type: Type.NUMBER,
                nullable: true,
                description: 'Total units consumed (kWh) for the bill.',
              },
              payableAmount: {
                type: Type.NUMBER,
                nullable: true,
                description:
                  'Primary payable bill amount in INR shown in the top summary/QR box.',
              },
              totalBillAmount: {
                type: Type.NUMBER,
                nullable: true,
                description:
                  'Exact Total bill amount (A+B+C) from the calculation table in INR.',
              },
              currentMonthBill: {
                type: Type.NUMBER,
                nullable: true,
                description: 'Current Month Bill amount in INR.',
              },
              billMonth: {
                type: Type.STRING,
                nullable: true,
                description: 'Full month and year label like "October 2026".',
              },
              billPeriod: {
                type: Type.STRING,
                nullable: true,
                description: 'Billing period date range string.',
              },
              caNumber: {
                type: Type.STRING,
                nullable: true,
                description: 'Consumer account / CA number.',
              },
              provider: {
                type: Type.STRING,
                nullable: true,
                description: 'Electricity provider name.',
              },
            },
          },
        };

        if (model === 'gemini-4-hydrogen') {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        return ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Body,
                },
              },
              { text: prompt },
            ],
          },
          config,
        });
      };

      const isTransientError = (err: unknown): boolean => {
        const msg = err instanceof Error ? err.message : String(err);
        return (
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('high demand') ||
          msg.includes('overloaded')
        );
      };

      const modelsToTry = ['gemini-4-hydrogen', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let response;
      let lastError: unknown = null;

      for (let i = 0; i < modelsToTry.length; i++) {
        try {
          if (i > 0) {
            await new Promise((resolve) => setTimeout(resolve, 600 * i));
          }
          response = await callExtract(modelsToTry[i]);
          break;
        } catch (err) {
          lastError = err;
          if (!isTransientError(err) || i === modelsToTry.length - 1) {
            throw err;
          }
        }
      }

      if (!response) {
        throw lastError || new Error('Could not reach bill extraction service.');
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Could not read values from this file. Please enter them manually.',
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: 'Received an unreadable response while scanning the bill. Please try again or enter values manually.',
        });
        return;
      }

      const result: ExtractedBillResult = {
        unitsConsumed: sanitizeNumber(parsed.unitsConsumed),
        payableAmount: sanitizeNumber(parsed.payableAmount),
        totalBillAmount: sanitizeNumber(parsed.totalBillAmount),
        currentMonthBill: sanitizeNumber(parsed.currentMonthBill),
        billMonth: sanitizeString(parsed.billMonth, 60),
        billPeriod: sanitizeString(parsed.billPeriod, 60),
        caNumber: sanitizeString(parsed.caNumber, 40),
        provider: sanitizeString(parsed.provider, 60),
      };

      if (
        result.unitsConsumed === null &&
        result.payableAmount === null &&
        result.totalBillAmount === null &&
        result.currentMonthBill === null
      ) {
        res.status(422).json({
          error: 'No electricity units or bill amount could be detected in this file. Please upload a clearer Adani bill PDF/screenshot or enter values manually.',
        });
        return;
      }

      res.json(result);
    } catch (err) {
      const rawMsg =
        err instanceof Error ? err.message : 'Failed to extract electricity bill details.';
      let friendlyMsg = rawMsg;
      try {
        const parsedErr = JSON.parse(rawMsg);
        if (typeof parsedErr?.error?.message === 'string') {
          friendlyMsg = parsedErr.error.message;
        }
      } catch {
        // Keep rawMsg if not JSON
      }

      const status =
        rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')
          ? 403
          : rawMsg.includes('RESOURCE_EXHAUSTED')
            ? 429
            : rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE')
              ? 503
              : 500;
      res.status(status).json({ error: friendlyMsg });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';

    if (hmrDisabled) {
      const noopViteClient = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.local');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + hash;
}
export class ErrorOverlay extends HTMLElement {}
`;
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(noopViteClient);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !hmrDisabled,
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
