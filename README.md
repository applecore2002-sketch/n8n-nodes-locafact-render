# n8n-nodes-locafact-render

Render deterministic SVG-to-PNG card templates inside n8n workflows via `POST https://locafact.com/v1/render`.

[![npm](https://img.shields.io/npm/v/n8n-nodes-locafact-render.svg)](https://www.npmjs.com/package/n8n-nodes-locafact-render)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

- Zero runtime dependencies, zero telemetry, zero install lifecycle hooks
- Independent MIT community node (not affiliated with or endorsed by n8n GmbH)
- Default `preview` mode works anonymously with no API key required

## 1. Install in 30 seconds

In self-hosted n8n: **Settings -> Community Nodes -> Install**, then enter:

```text
n8n-nodes-locafact-render
```

Restart n8n if the node does not appear. To use watermark-free output, add an optional **LocaFact Render API** (`locaFactRenderApi`) credential with your API key.

*(Package publication status is tracked separately; install from npm only after release, or build locally from this repository.)*

### Local Development / Build

```bash
npm test
npm install --ignore-scripts
npm run build
```

Requirements: Node.js `>= 18.17.0` and `n8n-workflow` provided by the host n8n instance (peer dependency).

## 2. Minimal node JSON

Disclosure: I maintain this community node and the LocaFact Render API.

```json
{
  "nodes": [
    {
      "name": "LocaFact Render",
      "type": "n8n-nodes-locafact-render.locaFactRender",
      "typeVersion": 1,
      "position": [220, 300],
      "parameters": {
        "template": "og-blog",
        "outputMode": "preview",
        "title": "={{ $json.title }}",
        "subtitle": "={{ $json.subtitle }}",
        "brand": "example.com",
        "badge": "NEW POST",
        "accent": "#0ea5e9",
        "binaryPropertyName": "data"
      }
    }
  ]
}
```

Set `outputMode` to `clean` and attach the optional `locaFactRenderApi` credential to request watermark-free output. If `clean` is selected with no API key configured, the node logs a warning and degrades cleanly to watermarked `preview` mode (`watermarked: true`, `fallbackFromClean: true`).

The node outputs the validated PNG buffer to `binary[binaryPropertyName]` (default `binary.data`) plus JSON `{ template, format, mode, watermarked, fallbackFromClean, fileName, byteLength, params }`.

## 3. Free watermarked vs $39 one-time

| | Free preview mode | $39 one-time pack |
| :--- | :--- | :--- |
| Price | $0 | $39 one-time for 3,000 watermark-free renders, never expires (no monthly refill) |
| Credentials | None required | Optional `LocaFact Render API` key (`Authorization: Bearer <apiKey>`) |
| Watermark | Yes (`watermarked: true`) | No (`watermarked: false`) |
| Where | Browser preview on locafact.com or node `preview` mode | API: `POST https://locafact.com/v1/render` |

No subscription, no per-seat fee, and no payment prompt inside this node.

## 4. Node parameters & behavior

### Inputs

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `template` | options | Yes | `og-blog` | `og-blog`, `og-saas`, `ecommerce-promo`, `changelog-card`, `launch-card`, `testimonial-card`, `metric-milestone`, `linkedin-carousel`, `quote-card`, `certificate-pro`, `invoice-receipt`, `comparison-vs`, `podcast-episode`, `job-card` |
| `outputMode` | options | No | `preview` | `preview` (watermarked, sends no auth header) or `clean` (watermark-free with API key) |
| `title` | string | Yes | empty | Primary headline rendered on the card |
| `subtitle` | string | No | `""` | Secondary line below the title |
| `brand` | string | No | `""` | Brand name or domain label |
| `badge` | string | No | `""` | Short badge label |
| `accent` | color | No | `#0ea5e9` | 6-digit hex accent color |
| `additionalFields.theme` | options | No | `dark` | `dark` or `light` where supported by the template |
| `additionalFields.discount` | string | No | `""` | Promo discount text (`ecommerce-promo`) |
| `additionalFields.oldPrice` | string | No | `""` | Original price label (`ecommerce-promo`) |
| `additionalFields.newPrice` | string | No | `""` | Discounted price label (`ecommerce-promo`) |
| `additionalFields.code` | string | No | `""` | Coupon code label (`ecommerce-promo`) |
| `additionalFields.metricLabel` | string | No | `""` | Metric caption (`og-saas`, `metric-milestone`) |
| `additionalFields.metricValue` | string | No | `""` | Metric value (`og-saas`, `metric-milestone`) |
| `binaryPropertyName` | string | Yes | `data` | Target binary property name for the PNG output |

### Outputs & error handling

- **Binary output** (`binary[binaryPropertyName]`, default `binary.data`): checks the 8-byte PNG signature before emitting `image/png` with filename `<template>-<index>.png`.
- **Continue On Fail:** when disabled, invalid input or non-PNG responses throw `NodeOperationError`, and HTTP 4xx/5xx responses throw `NodeApiError`. When enabled, each failing item emits `{ error, statusCode, template, format, mode, watermarked, fallbackFromClean }` with `pairedItem` tracking.

### Request payload example

```json
{
  "template": "og-blog",
  "format": "png",
  "response": "binary",
  "params": {
    "title": "Deterministic PNG Cards in n8n",
    "subtitle": "Structured fields sent directly from workflow items",
    "brand": "example.com",
    "badge": "NEW POST",
    "accent": "#0ea5e9"
  }
}
```

## 5. Honest limits

What this node does **not** do:

- Fixed deterministic SVG-to-PNG templates only (14 templates). No free-form layout editor.
- No custom fonts or arbitrary font uploads.
- No AI photo generation.
- No headless Chrome, no Playwright, and no screenshotting arbitrary URLs.
- No PDF files or PDF output pipeline.
- No social network auto-posting.
- No analytics, telemetry, or runtime dependencies.
- Rate limits, concurrency ceilings, uptime SLA, and n8n community review timelines are not promised here.

Only send card field content you are authorized to transmit to `https://locafact.com/v1/render`.

## 6. FAQ

**Does the 3,000 render pool expire?** No. It is $39 one-time for 3,000 watermark-free renders, never expires (no monthly refill).

**Do I need a LocaFact account?** Not for `preview` mode. An API key is required only for watermark-free `clean` mode.

**Does it run locally?** No. Rendering runs server-side at `POST https://locafact.com/v1/render`.

**Can I pass a custom font?** No. Templates use fixed fonts.

**Is there a subscription?** No. One-time purchase only, no recurring fee.

## 7. Links

- Templates & live preview: https://locafact.com/workflows#try3
- Docs: https://locafact.com/docs
- API endpoint: `POST https://locafact.com/v1/render`
- Issues: https://github.com/applecore2002-sketch/n8n-nodes-locafact-render/issues
- License: [MIT](./LICENSE) © 2026 LocaFact
