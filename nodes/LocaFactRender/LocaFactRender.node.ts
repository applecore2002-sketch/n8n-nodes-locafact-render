import type {
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
  JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

import {
  DEFAULT_BINARY_PROPERTY,
  RENDER_ENDPOINT,
  SUPPORTED_TEMPLATES,
  buildRenderPayload,
  buildRequestHeaders,
  formatRenderError,
  isPngBuffer,
  resolveOutputMode,
  sanitizeFileName,
} from './renderHelpers';

export class LocaFactRender implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'LocaFact Render',
    name: 'locaFactRender',
    icon: 'file:locafact.svg',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["template"] + " (" + $parameter["outputMode"] + ")"}}',
    description:
      'Render deterministic PNG cards via POST https://locafact.com/v1/render. Preview mode is watermarked and needs no credentials. Watermark-free output requires an optional API Key ($39 one-time for 3,000 watermark-free renders, never expires (no monthly refill)).',
    defaults: {
      name: 'LocaFact Render',
    },
    inputs: ['main'],
    outputs: ['main'],
    credentials: [
      {
        name: 'locaFactRenderApi',
        required: false,
      },
    ],
    properties: [
      {
        displayName: 'Template',
        name: 'template',
        type: 'options',
        default: 'og-blog',
        required: true,
        options: SUPPORTED_TEMPLATES.map((tpl) => ({
          name: tpl.name,
          value: tpl.value,
        })),
        description: 'Deterministic SVG-to-PNG card template to render',
      },
      {
        displayName: 'Output Mode',
        name: 'outputMode',
        type: 'options',
        default: 'preview',
        options: [
          {
            name: 'Preview (Watermarked, No Credentials Needed)',
            value: 'preview',
            description: 'Sends no Authorization header and does not consume paid credits',
          },
          {
            name: 'Watermark-Free (Requires Optional API Key)',
            value: 'clean',
            description:
              'Uses LocaFact Render API credential. Falls back to watermarked preview with a warning if no key is set.',
          },
        ],
      },
      {
        displayName: 'Title',
        name: 'title',
        type: 'string',
        default: '',
        required: true,
        placeholder: 'Release Notes: v2.4',
        description: 'Primary headline rendered on the card',
      },
      {
        displayName: 'Subtitle',
        name: 'subtitle',
        type: 'string',
        default: '',
        placeholder: 'Deterministic PNG output from structured workflow fields',
        description: 'Optional secondary line rendered below the title',
      },
      {
        displayName: 'Brand',
        name: 'brand',
        type: 'string',
        default: '',
        placeholder: 'example.com',
        description: 'Optional brand name or domain shown on the card',
      },
      {
        displayName: 'Badge',
        name: 'badge',
        type: 'string',
        default: '',
        placeholder: 'NEW POST',
        description: 'Optional short label above or beside the title',
      },
      {
        displayName: 'Accent Color',
        name: 'accent',
        type: 'color',
        default: '#0ea5e9',
        description: 'Optional 6-digit hex accent color (for example #0ea5e9)',
      },
      {
        displayName: 'Additional Template Fields',
        name: 'additionalFields',
        type: 'collection',
        placeholder: 'Add Field',
        default: {},
        options: [
          {
            displayName: 'Theme',
            name: 'theme',
            type: 'options',
            default: 'dark',
            options: [
              { name: 'Dark', value: 'dark' },
              { name: 'Light', value: 'light' },
            ],
            description: 'Optional visual theme where supported by the template',
          },
          {
            displayName: 'Discount',
            name: 'discount',
            type: 'string',
            default: '',
            placeholder: '25% OFF',
            description: 'Optional promo badge text for ecommerce-promo',
          },
          {
            displayName: 'Old Price',
            name: 'oldPrice',
            type: 'string',
            default: '',
            placeholder: '$80',
            description: 'Optional original price label for ecommerce-promo',
          },
          {
            displayName: 'New Price',
            name: 'newPrice',
            type: 'string',
            default: '',
            placeholder: '$60',
            description: 'Optional discounted price label for ecommerce-promo',
          },
          {
            displayName: 'Coupon Code',
            name: 'code',
            type: 'string',
            default: '',
            placeholder: 'SAMPLE25',
            description: 'Optional coupon code label for ecommerce-promo',
          },
          {
            displayName: 'Metric Label',
            name: 'metricLabel',
            type: 'string',
            default: '',
            placeholder: 'TEMPLATES',
            description: 'Optional metric caption for og-saas or metric-milestone',
          },
          {
            displayName: 'Metric Value',
            name: 'metricValue',
            type: 'string',
            default: '',
            placeholder: '14 READY',
            description: 'Optional metric value for og-saas or metric-milestone',
          },
        ],
      },
      {
        displayName: 'Binary Property',
        name: 'binaryPropertyName',
        type: 'string',
        default: DEFAULT_BINARY_PROPERTY,
        required: true,
        description: 'Name of the binary output property that stores the rendered PNG',
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const returnData: INodeExecutionData[] = [];

    for (let i = 0; i < items.length; i++) {
      const template = this.getNodeParameter('template', i) as string;
      const requestedMode = this.getNodeParameter('outputMode', i, 'preview') as string;
      const title = this.getNodeParameter('title', i) as string;
      const subtitle = this.getNodeParameter('subtitle', i, '') as string;
      const brand = this.getNodeParameter('brand', i, '') as string;
      const badge = this.getNodeParameter('badge', i, '') as string;
      const accent = this.getNodeParameter('accent', i, '') as string;
      const additionalFields = this.getNodeParameter('additionalFields', i, {}) as Record<
        string,
        string
      >;
      const binaryPropertyName =
        (this.getNodeParameter('binaryPropertyName', i, DEFAULT_BINARY_PROPERTY) as string).trim() ||
        DEFAULT_BINARY_PROPERTY;

      let apiKey = '';
      try {
        const credentials = await this.getCredentials('locaFactRenderApi', i);
        apiKey = typeof credentials?.apiKey === 'string' ? credentials.apiKey.trim() : '';
      } catch {
        apiKey = '';
      }

      const modeInfo = resolveOutputMode(requestedMode, apiKey);
      if (modeInfo.warning) {
        this.logger.warn(modeInfo.warning);
      }

      try {
        const payload = buildRenderPayload(template, {
          title,
          subtitle,
          brand,
          badge,
          accent,
          theme: additionalFields.theme,
          discount: additionalFields.discount,
          oldPrice: additionalFields.oldPrice,
          newPrice: additionalFields.newPrice,
          code: additionalFields.code,
          metricLabel: additionalFields.metricLabel,
          metricValue: additionalFields.metricValue,
        });

        const headers = buildRequestHeaders(modeInfo.useAuth, apiKey);

        const rawResponse = await this.helpers.httpRequest({
          method: 'POST',
          url: RENDER_ENDPOINT,
          headers,
          body: JSON.stringify(payload),
          json: false,
          encoding: 'arraybuffer',
          timeout: 30000,
        });

        const pngBuffer = Buffer.isBuffer(rawResponse)
          ? rawResponse
          : Buffer.from(rawResponse as ArrayBuffer);

        if (!isPngBuffer(pngBuffer)) {
          throw new NodeOperationError(
            this.getNode(),
            'Render endpoint did not return a valid PNG binary response.',
            { itemIndex: i },
          );
        }

        const fileName = sanitizeFileName(payload.template, i);
        const binaryData = await this.helpers.prepareBinaryData(
          pngBuffer,
          fileName,
          'image/png',
        );

        returnData.push({
          json: {
            template: payload.template,
            format: payload.format,
            mode: modeInfo.mode,
            watermarked: modeInfo.watermarked,
            fallbackFromClean: modeInfo.fallbackFromClean,
            fileName,
            byteLength: pngBuffer.length,
            params: payload.params,
          },
          binary: {
            [binaryPropertyName]: binaryData,
          },
          pairedItem: { item: i },
        });
      } catch (err) {
        const { message, statusCode } = formatRenderError(err);

        if (this.continueOnFail()) {
          returnData.push({
            json: {
              error: message,
              statusCode,
              template,
              format: 'png',
              mode: modeInfo.mode,
              watermarked: modeInfo.watermarked,
              fallbackFromClean: modeInfo.fallbackFromClean,
            },
            pairedItem: { item: i },
          });
          continue;
        }

        if (err instanceof NodeOperationError || err instanceof NodeApiError) {
          throw err;
        }

        if (statusCode !== null) {
          throw new NodeApiError(this.getNode(), err as JsonObject, {
            itemIndex: i,
            message,
          });
        }

        throw new NodeOperationError(this.getNode(), message, { itemIndex: i });
      }
    }

    return [returnData];
  }
}
