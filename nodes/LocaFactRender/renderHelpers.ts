export const RENDER_ENDPOINT = 'https://locafact.com/v1/render';
export const DEFAULT_BINARY_PROPERTY = 'data';
export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export const SUPPORTED_TEMPLATES = [
  { name: 'OG Blog', value: 'og-blog' },
  { name: 'OG SaaS', value: 'og-saas' },
  { name: 'E-commerce Promo', value: 'ecommerce-promo' },
  { name: 'Changelog Card', value: 'changelog-card' },
  { name: 'Launch Card', value: 'launch-card' },
  { name: 'Testimonial Card', value: 'testimonial-card' },
  { name: 'Metric Milestone', value: 'metric-milestone' },
  { name: 'LinkedIn Carousel', value: 'linkedin-carousel' },
  { name: 'Quote Card', value: 'quote-card' },
  { name: 'Certificate Pro', value: 'certificate-pro' },
  { name: 'Invoice Receipt', value: 'invoice-receipt' },
  { name: 'Comparison VS', value: 'comparison-vs' },
  { name: 'Podcast Episode', value: 'podcast-episode' },
  { name: 'Job Card', value: 'job-card' },
] as const;

export type RenderTemplateId = (typeof SUPPORTED_TEMPLATES)[number]['value'];
export type RequestedOutputMode = 'preview' | 'clean';
export type RenderTheme = 'dark' | 'light';

export interface RenderParamsInput {
  title?: string;
  subtitle?: string;
  brand?: string;
  badge?: string;
  accent?: string;
  theme?: string;
  discount?: string;
  oldPrice?: string;
  newPrice?: string;
  code?: string;
  metricLabel?: string;
  metricValue?: string;
}

export interface RenderPayload {
  template: RenderTemplateId;
  format: 'png';
  response: 'binary';
  params: Record<string, string>;
}

export interface ResolvedOutputMode {
  mode: RequestedOutputMode;
  watermarked: boolean;
  fallbackFromClean: boolean;
  useAuth: boolean;
  warning?: string;
}

const VALID_TEMPLATE_SET = new Set<string>(SUPPORTED_TEMPLATES.map((t) => t.value));
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function cleanText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

export function buildRenderPayload(
  template: string,
  input: RenderParamsInput,
): RenderPayload {
  const normalizedTemplate = cleanText(template);
  if (!VALID_TEMPLATE_SET.has(normalizedTemplate)) {
    throw new Error(`Unsupported template "${normalizedTemplate}".`);
  }

  const title = cleanText(input.title);
  if (!title) {
    throw new Error('The "title" field is required.');
  }

  const params: Record<string, string> = { title };
  const optionalKeys: Array<keyof RenderParamsInput> = [
    'subtitle',
    'brand',
    'badge',
    'theme',
    'discount',
    'oldPrice',
    'newPrice',
    'code',
    'metricLabel',
    'metricValue',
  ];

  for (const key of optionalKeys) {
    const val = cleanText(input[key]);
    if (val) {
      params[key] = val;
    }
  }

  const accent = cleanText(input.accent);
  if (accent) {
    if (!HEX_COLOR_RE.test(accent)) {
      throw new Error(
        `Invalid accent color "${accent}". Expected a 6-digit hex value such as #0ea5e9.`,
      );
    }
    params.accent = accent;
  }

  return {
    template: normalizedTemplate as RenderTemplateId,
    format: 'png',
    response: 'binary',
    params,
  };
}

export function resolveOutputMode(
  requestedMode: string,
  rawApiKey: string,
): ResolvedOutputMode {
  const apiKey = cleanText(rawApiKey);
  if (requestedMode === 'clean') {
    if (apiKey) {
      return {
        mode: 'clean',
        watermarked: false,
        fallbackFromClean: false,
        useAuth: true,
      };
    }
    return {
      mode: 'preview',
      watermarked: true,
      fallbackFromClean: true,
      useAuth: false,
      warning:
        'LocaFact Render: no API Key configured; falling back to watermarked preview mode. Add a LocaFact Render API credential for watermark-free output ($39 one-time for 3,000 watermark-free renders, never expires (no monthly refill)).',
    };
  }

  return {
    mode: 'preview',
    watermarked: true,
    fallbackFromClean: false,
    useAuth: false,
  };
}

export function buildRequestHeaders(
  useAuth: boolean,
  rawApiKey: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'image/png',
  };
  const apiKey = cleanText(rawApiKey);
  if (useAuth && apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

export function isPngBuffer(buf: Uint8Array | Buffer): boolean {
  if (!buf || buf.length < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (buf[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

export function sanitizeFileName(template: string, itemIndex: number): string {
  const safeTemplate = cleanText(template)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'render';
  const safeIndex = Number.isInteger(itemIndex) && itemIndex >= 0 ? itemIndex : 0;
  return `${safeTemplate}-${safeIndex}.png`;
}

export function formatRenderError(err: unknown): {
  message: string;
  statusCode: number | null;
} {
  if (err && typeof err === 'object') {
    const record = err as Record<string, unknown>;
    const rawStatus =
      record.statusCode ??
      record.httpCode ??
      (record.response && typeof record.response === 'object'
        ? (record.response as Record<string, unknown>).statusCode
        : undefined);
    const parsedStatus =
      typeof rawStatus === 'number'
        ? rawStatus
        : typeof rawStatus === 'string' && /^\d+$/.test(rawStatus)
          ? Number(rawStatus)
          : null;
    const msg =
      typeof record.message === 'string' && record.message.trim()
        ? record.message.trim()
        : 'LocaFact Render request failed.';
    return { message: msg, statusCode: parsedStatus };
  }
  return {
    message: err instanceof Error ? err.message : String(err || 'LocaFact Render request failed.'),
    statusCode: null,
  };
}
