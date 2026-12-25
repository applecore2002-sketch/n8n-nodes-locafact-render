import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_BINARY_PROPERTY,
  PNG_SIGNATURE,
  RENDER_ENDPOINT,
  SUPPORTED_TEMPLATES,
  buildRenderPayload,
  buildRequestHeaders,
  formatRenderError,
  isPngBuffer,
  resolveOutputMode,
  sanitizeFileName,
} from '../nodes/LocaFactRender/renderHelpers.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPECTED_PRICE =
  '$39 one-time for 3,000 watermark-free renders, never expires (no monthly refill)';

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function listFilesRecursive(dir, base = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, base));
    } else {
      results.push(path.relative(base, full).replace(/\\/g, '/'));
    }
  }
  return results;
}

test('1. package.json conforms to n8n community node manifest with zero runtime deps and zero postinstall', () => {
  const pkg = JSON.parse(readRel('package.json'));

  assert.equal(pkg.name, 'n8n-nodes-locafact-render');
  assert.equal(pkg.license, 'MIT');
  assert.ok(Array.isArray(pkg.keywords));
  for (const kw of ['n8n-community-node-package', 'n8n', 'opengraph', 'png', 'image-generation', 'locafact']) {
    assert.ok(pkg.keywords.includes(kw), `missing keyword: ${kw}`);
  }

  assert.equal(pkg.n8n?.n8nNodesApiVersion, 1);
  assert.deepEqual(pkg.n8n?.credentials, ['dist/credentials/LocaFactRenderApi.credentials.js']);
  assert.deepEqual(pkg.n8n?.nodes, ['dist/nodes/LocaFactRender/LocaFactRender.node.js']);

  // Zero runtime dependencies and no telemetry packages anywhere.
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);

  // Zero lifecycle install hooks.
  const scripts = pkg.scripts || {};
  for (const forbidden of ['preinstall', 'install', 'postinstall', 'postuninstall']) {
    assert.equal(scripts[forbidden], undefined, `forbidden script: ${forbidden}`);
  }
  assert.equal(scripts.publish, undefined);

  // Package publish whitelist excludes source tests and secrets.
  assert.ok(Array.isArray(pkg.files));
  assert.ok(pkg.files.includes('dist'));
  assert.ok(!pkg.files.includes('.env'));
});

test('2. codex metadata JSON and SVG icon satisfy hygiene and size limits', () => {
  const codex = JSON.parse(readRel('nodes/LocaFactRender/LocaFactRender.node.json'));
  assert.equal(codex.node, 'n8n-nodes-locafact-render.locaFactRender');
  assert.ok(Array.isArray(codex.categories) && codex.categories.length > 0);
  assert.equal(codex.resources?.primaryDocumentation?.[0]?.url, 'https://locafact.com/docs');
  assert.equal(codex.resources?.credentialDocumentation?.[0]?.url, 'https://locafact.com/docs');

  const svgPath = path.join(ROOT, 'nodes', 'LocaFactRender', 'locafact.svg');
  const svgStat = fs.statSync(svgPath);
  const svgContent = fs.readFileSync(svgPath, 'utf8');
  assert.ok(svgStat.size > 0 && svgStat.size <= 2048, `svg size out of range: ${svgStat.size}`);
  assert.match(svgContent, /^<svg\b/);
  assert.doesNotMatch(svgContent, /<script\b|xlink:href|href=|onload=/i);
});

test('3. credential class defines optional masked API key with no hardcoded secret', () => {
  const credSource = readRel('credentials/LocaFactRenderApi.credentials.ts');
  assert.match(credSource, /export class LocaFactRenderApi implements ICredentialType/);
  assert.match(credSource, /name\s*=\s*'locaFactRenderApi'/);
  assert.match(credSource, /password:\s*true/);
  assert.match(credSource, /required:\s*false/);
  assert.match(credSource, /default:\s*''/);
  assert.match(credSource, /documentationUrl\s*=\s*'https:\/\/locafact\.com\/docs'/);
  assert.doesNotMatch(credSource, /required:\s*true/);
});

test('4. node class defines optional credentials, preview default, required templates, and continueOnFail', () => {
  const nodeSource = readRel('nodes/LocaFactRender/LocaFactRender.node.ts');
  assert.match(nodeSource, /export class LocaFactRender implements INodeType/);
  assert.match(nodeSource, /name:\s*'locaFactRender'/);
  assert.match(nodeSource, /name:\s*'locaFactRenderApi',\s*required:\s*false/);
  assert.match(nodeSource, /name:\s*'outputMode'[\s\S]*?default:\s*'preview'/);
  assert.match(nodeSource, /default:\s*DEFAULT_BINARY_PROPERTY/);
  assert.match(nodeSource, /this\.continueOnFail\(\)/);
  assert.match(nodeSource, /this\.helpers\.prepareBinaryData/);
  assert.match(nodeSource, /NodeApiError/);
  assert.match(nodeSource, /NodeOperationError/);

  assert.equal(DEFAULT_BINARY_PROPERTY, 'data');
  const templateIds = SUPPORTED_TEMPLATES.map((t) => t.value);
  for (const requiredId of ['og-blog', 'og-saas', 'ecommerce-promo', 'changelog-card']) {
    assert.ok(templateIds.includes(requiredId), `missing template: ${requiredId}`);
  }
  assert.equal(templateIds.length, 14);
});

test('5. buildRenderPayload constructs og-blog payload and strips empty optional fields', () => {
  const payload = buildRenderPayload('og-blog', {
    title: '  Hello n8n  ',
    subtitle: '  Deterministic card  ',
    badge: 'NEW POST',
    brand: 'example.com',
    accent: '#0ea5e9',
    discount: '   ',
  });

  assert.deepEqual(payload, {
    template: 'og-blog',
    format: 'png',
    response: 'binary',
    params: {
      title: 'Hello n8n',
      subtitle: 'Deterministic card',
      brand: 'example.com',
      badge: 'NEW POST',
      accent: '#0ea5e9',
    },
  });
});

test('6. buildRenderPayload supports ecommerce-promo fields and rejects invalid input', () => {
  const payload = buildRenderPayload('ecommerce-promo', {
    title: 'Canvas daypack',
    theme: 'dark',
    discount: '25% OFF',
    oldPrice: '$80',
    newPrice: '$60',
    code: 'SAMPLE25',
    accent: '#147564',
  });

  assert.equal(payload.template, 'ecommerce-promo');
  assert.equal(payload.params.discount, '25% OFF');
  assert.equal(payload.params.oldPrice, '$80');
  assert.equal(payload.params.newPrice, '$60');
  assert.equal(payload.params.code, 'SAMPLE25');

  assert.throws(() => buildRenderPayload('unknown-tpl', { title: 'Test' }), /Unsupported template/);
  assert.throws(() => buildRenderPayload('og-saas', { title: '   ' }), /required/);
  assert.throws(() => buildRenderPayload('og-saas', { title: 'Test', accent: 'blue' }), /hex/);
});

test('7. resolveOutputMode and buildRequestHeaders enforce preview isolation and graceful fallback', () => {
  const previewWithKey = resolveOutputMode('preview', 'sk_test_example');
  assert.equal(previewWithKey.mode, 'preview');
  assert.equal(previewWithKey.watermarked, true);
  assert.equal(previewWithKey.fallbackFromClean, false);
  assert.equal(previewWithKey.useAuth, false);
  assert.equal(buildRequestHeaders(previewWithKey.useAuth, 'sk_test_example').Authorization, undefined);

  const cleanWithKey = resolveOutputMode('clean', 'sk_test_example');
  assert.equal(cleanWithKey.mode, 'clean');
  assert.equal(cleanWithKey.watermarked, false);
  assert.equal(cleanWithKey.fallbackFromClean, false);
  assert.equal(cleanWithKey.useAuth, true);
  assert.equal(
    buildRequestHeaders(cleanWithKey.useAuth, 'sk_test_example').Authorization,
    'Bearer sk_test_example',
  );

  const cleanWithoutKey = resolveOutputMode('clean', '   ');
  assert.equal(cleanWithoutKey.mode, 'preview');
  assert.equal(cleanWithoutKey.watermarked, true);
  assert.equal(cleanWithoutKey.fallbackFromClean, true);
  assert.equal(cleanWithoutKey.useAuth, false);
  assert.ok(cleanWithoutKey.warning && cleanWithoutKey.warning.includes(EXPECTED_PRICE));
  assert.equal(buildRequestHeaders(cleanWithoutKey.useAuth, '').Authorization, undefined);
});

test('8. isPngBuffer, sanitizeFileName, and formatRenderError handle binary and error edge cases', () => {
  const validPng = Buffer.from([...PNG_SIGNATURE, 0x00, 0x00, 0x00, 0x0d]);
  assert.equal(isPngBuffer(validPng), true);
  assert.equal(isPngBuffer(Buffer.from('{"error":"bad request"}')), false);
  assert.equal(isPngBuffer(Buffer.alloc(3)), false);

  assert.equal(sanitizeFileName('og-blog', 2), 'og-blog-2.png');
  assert.equal(sanitizeFileName('../evil/name!!', -1), 'evil-name-0.png');

  assert.deepEqual(formatRenderError({ statusCode: 429, message: 'Too Many Requests' }), {
    message: 'Too Many Requests',
    statusCode: 429,
  });
  assert.deepEqual(formatRenderError({ response: { statusCode: '502' }, message: 'Bad Gateway' }), {
    message: 'Bad Gateway',
    statusCode: 502,
  });
  assert.deepEqual(formatRenderError(new Error('Network down')), {
    message: 'Network down',
    statusCode: null,
  });
});

test('9. canonical endpoint and unique $39 quote match single source of truth across repo', () => {
  assert.equal(RENDER_ENDPOINT, 'https://locafact.com/v1/render');

  const readme = readRel('README.md');
  const nodeTs = readRel('nodes/LocaFactRender/LocaFactRender.node.ts');
  const credTs = readRel('credentials/LocaFactRenderApi.credentials.ts');
  const helpersTs = readRel('nodes/LocaFactRender/renderHelpers.ts');

  for (const [label, content] of [
    ['README.md', readme],
    ['LocaFactRender.node.ts', nodeTs],
    ['LocaFactRenderApi.credentials.ts', credTs],
    ['renderHelpers.ts', helpersTs],
  ]) {
    assert.ok(content.includes(EXPECTED_PRICE), `${label} missing canonical $39 quote`);
  }

  assert.ok(readme.includes('POST https://locafact.com/v1/render'));
  assert.ok(helpersTs.includes('https://locafact.com/v1/render'));
});

test('10. full-repo redline scan reports zero hits', () => {
  const files = listFilesRecursive(ROOT).filter((f) => f !== 'tests/node-spec.test.mjs');
  const forbiddenPatterns = [
    { name: 'deprecated endpoint /v1/preview', re: /\/v1\/preview\b/i },
    { name: 'cross-SKU price $19/$29/$79/$199', re: /\$(?:19|29|79|199)\b/ },
    { name: 'monthly subscription pitch', re: /\/mo\b|per month|monthly subscription|monthly plan/i },
    { name: 'cross-SKU identifier', re: /workflow-seo-skills|skill-builder|agentseo-guard|audit_page_seo|propose_seo_diff|llms-txt-geo-architect|wpexport|foundnow|lantern|pdffields/i },
    { name: 'PDF paid pitch', re: /pdf-to-excel|pdf export/i },
    { name: 'speed or ms exaggeration', re: /\b\d+\s*ms\b|\bmilliseconds?\b|\bsub-second\b|\bin seconds\b|\bfastest\b|\bblazing fast\b|\blightning fast\b|\bzero-latency\b|\binstantaneous\b/i },
    { name: 'AI cliché', re: /\b(?:unlock|unleash|leverage|elevate|seamless|game-changer|revolutionize|supercharge|delve|dive into|cutting-edge|effortless|hope this helps|great question|as an AI|no-brainer|must-have|10x)\b/i },
    { name: 'ranking/revenue/superlative claim', re: /\b(?:rank #1|guaranteed|boost your rankings|dominate google|passive income|official|certified|best|#1)\b/i },
    { name: 'postinstall hook', re: /\bpostinstall\b/i },
    { name: 'local Windows path', re: /[A-Za-z]:\\/ },
    { name: 'secret-like token', re: /\b(?:sk_live_|sk_test_|ghp_|npm_)[A-Za-z0-9]{12,}/ },
    { name: 'auto social posting claim', re: /auto(?:matically)?\s+post(?:s|ing)?\s+to\s+(?:x|twitter|linkedin|instagram|tiktok|reddit)/i },
    { name: 'placeholder domain token', re: /<API\s*域名>|<官方文档域名>/ },
  ];

  const hits = [];
  for (const rel of files) {
    const content = readRel(rel);
    for (const rule of forbiddenPatterns) {
      const m = content.match(rule.re);
      if (m) {
        hits.push(`${rel}: [${rule.name}] matched "${m[0]}"`);
      }
    }
  }

  assert.deepEqual(hits, [], `Redline scan failed:\n${hits.join('\n')}`);
});
