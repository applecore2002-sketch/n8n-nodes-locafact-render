import type {
  IAuthenticateGeneric,
  ICredentialType,
  INodeProperties,
} from 'n8n-workflow';

export class LocaFactRenderApi implements ICredentialType {
  name = 'locaFactRenderApi';
  displayName = 'LocaFact Render API';
  documentationUrl = 'https://locafact.com/docs';

  properties: INodeProperties[] = [
    {
      displayName: 'API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: {
        password: true,
      },
      default: '',
      required: false,
      description:
        'Optional API Key for watermark-free production renders. Leave empty when using anonymous watermarked preview mode. One-time pack: $39 one-time for 3,000 watermark-free renders, never expires (no monthly refill).',
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: {
      headers: {
        Authorization: '={{$credentials.apiKey ? "Bearer " + $credentials.apiKey : ""}}',
      },
    },
  };
}
