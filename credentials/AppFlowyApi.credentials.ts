import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class AppFlowyApi implements ICredentialType {
	name = 'appFlowyApi';
	displayName = 'AppFlowy Cloud API';
	documentationUrl = 'https://github.com/AppFlowy-IO/AppFlowy-Cloud';

	properties: INodeProperties[] = [
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://beta.appflowy.cloud',
			placeholder: 'https://beta.appflowy.cloud',
			required: true,
			description:
				'Base URL of your AppFlowy Cloud or self-hosted AppFlowy Cloud server (without trailing slash)',
		},
		{
			displayName: 'Access Token',
			name: 'accessToken',
			type: 'string',
			typeOptions: {
				password: true,
			},
			default: '',
			required: true,
			description:
				'GoTrue Bearer JWT access token sent via the Authorization header (Authorization: Bearer <token>)',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.accessToken}}',
				Accept: 'application/json',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}',
			url: '/api/user/profile',
			method: 'GET',
		},
	};
}
