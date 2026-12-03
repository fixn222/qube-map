import { z } from 'zod';
import type { FileClassification, ParsedFile } from './types.js';
import { fallbackClassify } from './heuristics.js';

export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
export const DEFAULT_OLLAMA_MODEL = 'qwen3.5:4b';

const OllamaRoleSchema = z.object({
  role: z.enum([
    'entrypoint',
    'core',
    'service',
    'ui',
    'hook',
    'store',
    'api',
    'types',
    'util',
    'config',
    'test',
    'barrel',
  ]),
  summary: z.string().min(5).max(180),
  tags: z.array(z.string().max(24)).max(4),
});

const OLLAMA_JSON_SCHEMA = {
  type: 'object',
  properties: {
    role: {
      type: 'string',
      enum: [
        'entrypoint',
        'core',
        'service',
        'ui',
        'hook',
        'store',
        'api',
        'types',
        'util',
        'config',
        'test',
        'barrel',
      ],
    },
    summary: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['role', 'summary', 'tags'],
  additionalProperties: false,
} as const;

export async function isOllamaReachable(
  ollamaUrl = DEFAULT_OLLAMA_URL,
  model = DEFAULT_OLLAMA_MODEL,
): Promise<{ reachable: boolean; hasModel: boolean }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${ollamaUrl}/api/tags`, { signal: controller.signal });
    if (!res.ok) return { reachable: false, hasModel: false };
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    const models = data.models ?? [];
    const baseName = model.split(':')[0];
    const hasModel = models.some((m) => m.name === model || m.name.startsWith(`${baseName}:`));
    return { reachable: true, hasModel };
  } catch {
    return { reachable: false, hasModel: false };
  } finally {
    clearTimeout(timeout);
  }
}

function buildCompactPrompt(file: ParsedFile): string {
  const exported = file.symbols
    .filter((s) => s.exported)
    .slice(0, 10)
    .map((s) => `${s.kind} ${s.name}${s.signature ?? ''}`)
    .join('; ');

  const imports = file.rawImports
    .slice(0, 10)
    .map((i) => i.specifier)
    .join(', ');

  return [
    `Classify this TypeScript/JS module's architectural role in 1 concise sentence.`,
    `File: ${file.relativePath} (${file.linesOfCode} LOC)`,
    `Exports: ${exported || 'none'}`,
    `Imports: ${imports || 'none'}`,
  ].join('\n');
}

export async function classifyWithOllama(
  file: ParsedFile,
  options: { ollamaUrl?: string; model?: string } = {},
): Promise<FileClassification> {
  const ollamaUrl = options.ollamaUrl ?? DEFAULT_OLLAMA_URL;
  const model = options.model ?? DEFAULT_OLLAMA_MODEL;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        keep_alive: '5m',
        format: OLLAMA_JSON_SCHEMA,
        options: {
          num_ctx: 2048,
          num_predict: 120,
          temperature: 0.1,
        },
        messages: [
          {
            role: 'system',
            content:
              'You are a software architecture classifier. Return strict JSON matching the schema. Keep summary under 140 chars.',
          },
          {
            role: 'user',
            content: buildCompactPrompt(file),
          },
        ],
      }),
    });

    if (!res.ok) {
      return fallbackClassify(file);
    }

    const payload = (await res.json()) as { message?: { content?: string } };
    const rawText = payload.message?.content?.trim();
    if (!rawText) {
      return fallbackClassify(file);
    }

    const parsedJson = JSON.parse(rawText);
    const validated = OllamaRoleSchema.safeParse(parsedJson);
    if (!validated.success) {
      return fallbackClassify(file);
    }

    return {
      role: validated.data.role,
      summary: validated.data.summary.trim(),
      tags: validated.data.tags.slice(0, 4),
      classifiedBy: 'ollama',
    };
  } catch {
    return fallbackClassify(file);
  } finally {
    clearTimeout(timeout);
  }
}
