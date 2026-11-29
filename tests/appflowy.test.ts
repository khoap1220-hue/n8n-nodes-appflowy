import assert from 'node:assert/strict';
import test from 'node:test';
import type { IExecuteFunctions, IHttpRequestOptions, INode } from 'n8n-workflow';

import { AppFlowyApi } from '../credentials/AppFlowyApi.credentials';
import { AppFlowy } from '../nodes/AppFlowy/AppFlowy.node';
import {
	AppFlowyApiError,
	buildAppFlowyRequest,
	buildParagraphBlock,
	encodePathSegment,
	extractRateLimitMetadata,
	formatAppFlowyError,
	normalizeBaseUrl,
	parseBlocksInput,
	parseCommaSeparatedIds,
	parseJsonObject,
	redactSecret,
	unwrapAppFlowyResponse,
	VIEW_LAYOUT,
	type AppFlowyCredentials,
} from '../nodes/AppFlowy/appflowyApi';

const SAMPLE_CREDS: AppFlowyCredentials = {
	baseUrl: 'https://beta.appflowy.cloud/',
	accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyJ9.sigValueSecret999',
};

const WS_ID = '550e8400-e29b-41d4-a716-446655440000';
const DB_ID = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const VIEW_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

// ---------------------------------------------------------------------------
// 1. Credential configuration tests
// ---------------------------------------------------------------------------

test('AppFlowyApi credential defines Bearer auth header and GET /api/user/profile test route', () => {
	const cred = new AppFlowyApi();
	assert.equal(cred.name, 'appFlowyApi');
	assert.equal(cred.displayName, 'AppFlowy Cloud API');

	const baseUrlProp = cred.properties.find((p) => p.name === 'baseUrl');
	const tokenProp = cred.properties.find((p) => p.name === 'accessToken');
	assert.ok(baseUrlProp);
	assert.equal(baseUrlProp.default, 'https://beta.appflowy.cloud');
	assert.equal(baseUrlProp.required, true);

	assert.ok(tokenProp);
	assert.equal(tokenProp.required, true);
	assert.equal(tokenProp.typeOptions?.password, true);

	assert.equal(cred.authenticate.type, 'generic');
	assert.equal(
		cred.authenticate.properties.headers?.Authorization,
		'=Bearer {{$credentials.accessToken}}',
	);
	assert.equal(cred.test.request.method, 'GET');
	assert.equal(cred.test.request.url, '/api/user/profile');
});

// ---------------------------------------------------------------------------
// 2. Base URL & path segment safety tests
// ---------------------------------------------------------------------------

test('normalizeBaseUrl strips trailing slashes and preserves self-hosted subpaths', () => {
	assert.equal(normalizeBaseUrl('https://beta.appflowy.cloud///'), 'https://beta.appflowy.cloud');
	assert.equal(
		normalizeBaseUrl(' https://notes.example.internal:8443/appflowy/ '),
		'https://notes.example.internal:8443/appflowy',
	);
	assert.equal(normalizeBaseUrl('http://localhost:8000/'), 'http://localhost:8000');
});

test('normalizeBaseUrl rejects empty, non-http, credentialed, or query-bearing URLs', () => {
	assert.throws(() => normalizeBaseUrl(''), /required/i);
	assert.throws(() => normalizeBaseUrl('ftp://beta.appflowy.cloud'), /http:\/\/ or https:\/\//i);
	assert.throws(() => normalizeBaseUrl('javascript:alert(1)'), /http:\/\/ or https:\/\//i);
	assert.throws(() => normalizeBaseUrl('https://user:pass@beta.appflowy.cloud'), /credentials/i);
	assert.throws(() => normalizeBaseUrl('https://beta.appflowy.cloud?foo=1'), /query/i);
	assert.throws(() => normalizeBaseUrl('not-a-url'), /valid http/i);
});

test('encodePathSegment encodes path traversal characters and rejects empty or dot segments', () => {
	assert.equal(encodePathSegment('workspaceId', WS_ID), WS_ID);
	assert.equal(
		encodePathSegment('workspaceId', '../admin/secret?x=1#y'),
		'..%2Fadmin%2Fsecret%3Fx%3D1%23y',
	);
	assert.throws(() => encodePathSegment('workspaceId', ''), /cannot be empty/i);
	assert.throws(() => encodePathSegment('workspaceId', '   '), /cannot be empty/i);
	assert.throws(() => encodePathSegment('workspaceId', '.'), /dot-segment/i);
	assert.throws(() => encodePathSegment('workspaceId', '..'), /dot-segment/i);
});

// ---------------------------------------------------------------------------
// 3. Workspace resource request builders
// ---------------------------------------------------------------------------

test('workspace:list builds GET /api/workspace with optional query params', () => {
	const minimal = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'workspace',
		operation: 'list',
	});
	assert.equal(minimal.method, 'GET');
	assert.equal(minimal.url, 'https://beta.appflowy.cloud/api/workspace');
	assert.equal(minimal.qs, undefined);
	assert.equal(minimal.headers.Authorization, `Bearer ${SAMPLE_CREDS.accessToken}`);

	const detailed = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'workspace',
		operation: 'list',
		includeMemberCount: true,
		includeRole: true,
	});
	assert.deepEqual(detailed.qs, {
		include_member_count: true,
		include_role: true,
	});
});

test('workspace:getFolder builds GET /api/workspace/{id}/folder with depth and root_view_id', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'workspace',
		operation: 'getFolder',
		workspaceId: WS_ID,
		depth: 3,
		rootViewId: VIEW_ID,
	});
	assert.equal(spec.method, 'GET');
	assert.equal(spec.url, `https://beta.appflowy.cloud/api/workspace/${WS_ID}/folder`);
	assert.deepEqual(spec.qs, { depth: 3, root_view_id: VIEW_ID });
});

test('workspace:getFolder rejects non-positive depth', () => {
	assert.throws(
		() =>
			buildAppFlowyRequest(SAMPLE_CREDS, {
				resource: 'workspace',
				operation: 'getFolder',
				workspaceId: WS_ID,
				depth: 0,
			}),
		/positive integer/i,
	);
});

test('workspace:inviteMember builds POST /api/workspace/{id}/invite with WorkspaceMemberInvitation array', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'workspace',
		operation: 'inviteMember',
		workspaceId: WS_ID,
		email: 'new-hire@example.com',
		role: 'Member',
		skipEmailSend: true,
	});
	assert.equal(spec.method, 'POST');
	assert.equal(spec.url, `https://beta.appflowy.cloud/api/workspace/${WS_ID}/invite`);
	assert.deepEqual(spec.body, [
		{
			email: 'new-hire@example.com',
			role: 'Member',
			skip_email_send: true,
			wait_email_send: false,
		},
	]);
});

test('workspace:inviteMember rejects invalid email addresses', () => {
	assert.throws(
		() =>
			buildAppFlowyRequest(SAMPLE_CREDS, {
				resource: 'workspace',
				operation: 'inviteMember',
				workspaceId: WS_ID,
				email: 'not-an-email',
				role: 'Member',
			}),
		/valid email/i,
	);
});

// ---------------------------------------------------------------------------
// 4. Database resource request builders
// ---------------------------------------------------------------------------

test('database:list builds GET /api/workspace/{ws}/database', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'database',
		operation: 'list',
		workspaceId: WS_ID,
	});
	assert.equal(spec.method, 'GET');
	assert.equal(spec.url, `https://beta.appflowy.cloud/api/workspace/${WS_ID}/database`);
});

test('database:getFields builds GET /api/workspace/{ws}/database/{db}/fields', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'database',
		operation: 'getFields',
		workspaceId: WS_ID,
		databaseId: DB_ID,
	});
	assert.equal(spec.method, 'GET');
	assert.equal(
		spec.url,
		`https://beta.appflowy.cloud/api/workspace/${WS_ID}/database/${DB_ID}/fields`,
	);
});

test('database:listRowIds builds GET /api/workspace/{ws}/database/{db}/row', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'database',
		operation: 'listRowIds',
		workspaceId: WS_ID,
		databaseId: DB_ID,
	});
	assert.equal(spec.method, 'GET');
	assert.equal(
		spec.url,
		`https://beta.appflowy.cloud/api/workspace/${WS_ID}/database/${DB_ID}/row`,
	);
});

test('database:listRowDetails normalizes comma-separated rowIds and sets with_doc', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'database',
		operation: 'listRowDetails',
		workspaceId: WS_ID,
		databaseId: DB_ID,
		rowIds: ' row-1 , row-2, ,row-3 ',
		withDoc: true,
	});
	assert.equal(spec.method, 'GET');
	assert.equal(
		spec.url,
		`https://beta.appflowy.cloud/api/workspace/${WS_ID}/database/${DB_ID}/row/detail`,
	);
	assert.deepEqual(spec.qs, {
		ids: 'row-1,row-2,row-3',
		with_doc: true,
	});
});

test('database:listUpdatedRowIds validates ISO-8601 after timestamp', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'database',
		operation: 'listUpdatedRowIds',
		workspaceId: WS_ID,
		databaseId: DB_ID,
		after: '2026-11-29T00:00:00Z',
	});
	assert.equal(spec.method, 'GET');
	assert.equal(
		spec.url,
		`https://beta.appflowy.cloud/api/workspace/${WS_ID}/database/${DB_ID}/row/updated`,
	);
	assert.deepEqual(spec.qs, { after: '2026-11-29T00:00:00Z' });

	assert.throws(
		() =>
			buildAppFlowyRequest(SAMPLE_CREDS, {
				resource: 'database',
				operation: 'listUpdatedRowIds',
				workspaceId: WS_ID,
				databaseId: DB_ID,
				after: 'not-a-timestamp',
			}),
		/ISO-8601/i,
	);
});

test('database:createRow builds POST /api/workspace/{ws}/database/{db}/row matching AddDatatabaseRow', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'database',
		operation: 'createRow',
		workspaceId: WS_ID,
		databaseId: DB_ID,
		cells: '{"Name":"Launch n8n node","Status":"In Progress","Tags":["automation","oss"]}',
		document: '# Notes\nSynced from n8n.',
	});
	assert.equal(spec.method, 'POST');
	assert.equal(
		spec.url,
		`https://beta.appflowy.cloud/api/workspace/${WS_ID}/database/${DB_ID}/row`,
	);
	assert.deepEqual(spec.body, {
		cells: {
			Name: 'Launch n8n node',
			Status: 'In Progress',
			Tags: ['automation', 'oss'],
		},
		document: '# Notes\nSynced from n8n.',
	});
});

test('database:upsertRow builds PUT /api/workspace/{ws}/database/{db}/row matching UpsertDatatabaseRow', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'database',
		operation: 'upsertRow',
		workspaceId: WS_ID,
		databaseId: DB_ID,
		preHash: 'external-crm-42',
		cells: { Description: 'Enterprise lead', Status: 'To Do' },
		document: 'Markdown row doc',
	});
	assert.equal(spec.method, 'PUT');
	assert.equal(
		spec.url,
		`https://beta.appflowy.cloud/api/workspace/${WS_ID}/database/${DB_ID}/row`,
	);
	assert.deepEqual(spec.body, {
		pre_hash: 'external-crm-42',
		cells: { Description: 'Enterprise lead', Status: 'To Do' },
		document: 'Markdown row doc',
	});
});

test('database:upsertRow rejects empty preHash and non-object cells', () => {
	assert.throws(
		() =>
			buildAppFlowyRequest(SAMPLE_CREDS, {
				resource: 'database',
				operation: 'upsertRow',
				workspaceId: WS_ID,
				databaseId: DB_ID,
				preHash: '   ',
				cells: {},
			}),
		/preHash/i,
	);
	assert.throws(
		() =>
			buildAppFlowyRequest(SAMPLE_CREDS, {
				resource: 'database',
				operation: 'createRow',
				workspaceId: WS_ID,
				databaseId: DB_ID,
				cells: '[1,2,3]',
			}),
		/JSON object/i,
	);
});

// ---------------------------------------------------------------------------
// 5. Page resource request builders
// ---------------------------------------------------------------------------

test('page:create builds POST /api/workspace/{ws}/page-view matching CreatePageParams and numeric ViewLayout', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'page',
		operation: 'create',
		workspaceId: WS_ID,
		parentViewId: VIEW_ID,
		layout: VIEW_LAYOUT.Calendar,
		name: 'Sprint Calendar',
		pageData: '{"type":"page","children":[]}',
	});
	assert.equal(spec.method, 'POST');
	assert.equal(spec.url, `https://beta.appflowy.cloud/api/workspace/${WS_ID}/page-view`);
	assert.deepEqual(spec.body, {
		parent_view_id: VIEW_ID,
		layout: 3,
		name: 'Sprint Calendar',
		page_data: { type: 'page', children: [] },
	});
});

test('page:get builds GET /api/workspace/{ws}/page-view/{viewId} with encoded segments', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'page',
		operation: 'get',
		workspaceId: WS_ID,
		viewId: 'view/with/slash',
	});
	assert.equal(spec.method, 'GET');
	assert.equal(
		spec.url,
		`https://beta.appflowy.cloud/api/workspace/${WS_ID}/page-view/view%2Fwith%2Fslash`,
	);
});

test('page:appendBlocks builds paragraph SerdeBlock payload matching AppFlowy-Cloud integration tests', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'page',
		operation: 'appendBlocks',
		workspaceId: WS_ID,
		viewId: VIEW_ID,
		contentMode: 'paragraph',
		paragraphText: 'Automated daily digest entry.',
	});
	assert.equal(spec.method, 'POST');
	assert.equal(
		spec.url,
		`https://beta.appflowy.cloud/api/workspace/${WS_ID}/page-view/${VIEW_ID}/append-block`,
	);
	assert.deepEqual(spec.body, {
		blocks: [
			{
				type: 'paragraph',
				data: {
					delta: [{ insert: 'Automated daily digest entry.' }],
				},
			},
		],
	});
});

test('page:appendBlocks supports raw SerdeBlock JSON array and rejects malformed blocks', () => {
	const spec = buildAppFlowyRequest(SAMPLE_CREDS, {
		resource: 'page',
		operation: 'appendBlocks',
		workspaceId: WS_ID,
		viewId: VIEW_ID,
		contentMode: 'blocksJson',
		blocksJson: JSON.stringify([
			{
				type: 'heading',
				data: { level: 2, delta: [{ insert: 'Weekly Summary' }] },
				children: [],
			},
		]),
	});
	assert.deepEqual(spec.body, {
		blocks: [
			{
				type: 'heading',
				data: { level: 2, delta: [{ insert: 'Weekly Summary' }] },
				children: [],
			},
		],
	});

	assert.throws(() => parseBlocksInput('[]'), /non-empty JSON array/i);
	assert.throws(() => parseBlocksInput('[{"data":{}}]'), /missing a non-empty string "type"/i);
	assert.throws(() => parseBlocksInput('[{"type":"paragraph","data":[]}]'), /object "data"/i);
	assert.throws(() => buildParagraphBlock(''), /paragraphText/i);
});

// ---------------------------------------------------------------------------
// 6. Helper validators & AppResponse<T> unwrapping
// ---------------------------------------------------------------------------

test('parseJsonObject and parseCommaSeparatedIds handle valid and invalid inputs', () => {
	assert.deepEqual(parseJsonObject('', 'cells'), {});
	assert.deepEqual(parseJsonObject('{"a":1}', 'cells'), { a: 1 });
	assert.throws(() => parseJsonObject('{bad json', 'cells'), /valid JSON/i);
	assert.equal(parseCommaSeparatedIds(' id1 , id2 ', 'rowIds'), 'id1,id2');
	assert.throws(() => parseCommaSeparatedIds(' , , ', 'rowIds'), /at least one ID/i);
});

test('unwrapAppFlowyResponse unwraps data on code=0, handles void ok, and throws on non-zero code', () => {
	assert.deepEqual(
		unwrapAppFlowyResponse({ code: 0, message: '', data: [{ id: 'db-1' }] }),
		[{ id: 'db-1' }],
	);
	assert.deepEqual(unwrapAppFlowyResponse({ code: 0, message: 'ok' }), {
		ok: true,
		code: 0,
		message: 'ok',
	});
	assert.deepEqual(unwrapAppFlowyResponse({ raw: true }), { raw: true });

	assert.throws(
		() => unwrapAppFlowyResponse({ code: -2, message: 'Record not found' }),
		(err: unknown) => {
			assert.ok(err instanceof AppFlowyApiError);
			assert.equal(err.appFlowyCode, -2);
			assert.match(err.message, /code -2/);
			return true;
		},
	);
});

// ---------------------------------------------------------------------------
// 7. Token redaction & HTTP 429 retry metadata tests
// ---------------------------------------------------------------------------

test('redactSecret scrubs exact token, URL-encoded token, Bearer headers, and JWTs', () => {
	const rawSecret = 'af_tok/abc+123=xyz';
	const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.supersecretSignature';
	const noisy = `Auth failed: Authorization: Bearer ${rawSecret}, qs=${encodeURIComponent(rawSecret)}, jwt=${jwt}, json={"accessToken":"topsecret"}`;
	const clean = redactSecret(noisy, rawSecret);

	assert.equal(clean.includes(rawSecret), false);
	assert.equal(clean.includes(encodeURIComponent(rawSecret)), false);
	assert.equal(clean.includes('supersecretSignature'), false);
	assert.equal(clean.includes('topsecret'), false);
	assert.match(clean, /Bearer \[REDACTED\]/);
	assert.match(clean, /"accessToken":"\[REDACTED\]"/);
});

test('extractRateLimitMetadata parses HTTP 429 numeric Retry-After and X-RateLimit headers', () => {
	const meta = extractRateLimitMetadata({
		statusCode: 429,
		response: {
			headers: {
				'Retry-After': '45',
				'X-RateLimit-Limit': '120',
				'X-RateLimit-Remaining': '0',
				'X-RateLimit-Reset': '1795940000',
			},
		},
	});
	assert.deepEqual(meta, {
		statusCode: 429,
		retryAfterSeconds: 45,
		retryAfterRaw: '45',
		limit: 120,
		remaining: 0,
		reset: '1795940000',
	});
});

test('extractRateLimitMetadata parses HTTP-date Retry-After and returns null for non-429 errors', () => {
	const nowMs = Date.parse('2026-11-29T07:00:00Z');
	const meta = extractRateLimitMetadata(
		{
			response: {
				status: 429,
				headers: {
					'retry-after': 'Sun, 29 Nov 2026 07:01:30 GMT',
				},
			},
		},
		nowMs,
	);
	assert.ok(meta);
	assert.equal(meta.retryAfterSeconds, 90);

	assert.equal(extractRateLimitMetadata({ statusCode: 500, headers: { 'retry-after': '10' } }), null);
});

test('formatAppFlowyError combines HTTP 429 retry metadata with strict token redaction', () => {
	const formatted = formatAppFlowyError(
		{
			statusCode: 429,
			message: `Too Many Requests for Bearer ${SAMPLE_CREDS.accessToken}`,
			response: {
				headers: {
					'Retry-After': '12',
					'X-RateLimit-Remaining': '0',
				},
			},
		},
		SAMPLE_CREDS.accessToken,
	);

	assert.equal(formatted.statusCode, 429);
	assert.equal(formatted.rateLimit?.retryAfterSeconds, 12);
	assert.equal(formatted.rateLimit?.remaining, 0);
	assert.equal(formatted.message.includes(SAMPLE_CREDS.accessToken), false);
	assert.match(formatted.message, /Retry after 12s/);
	assert.match(formatted.message, /\[REDACTED\]/);
});

// ---------------------------------------------------------------------------
// 8. End-to-end AppFlowy.execute() tests with mocked n8n execution context
// ---------------------------------------------------------------------------

function createMockExecuteContext(options: {
	itemsCount?: number;
	paramsByItem: Array<Record<string, unknown>>;
	credentials?: AppFlowyCredentials;
	continueOnFail?: boolean;
	httpResponder: (req: IHttpRequestOptions) => Promise<unknown>;
}): {
	ctx: IExecuteFunctions;
	recordedRequests: IHttpRequestOptions[];
} {
	const recordedRequests: IHttpRequestOptions[] = [];
	const itemsCount = options.itemsCount ?? options.paramsByItem.length;
	const items = Array.from({ length: itemsCount }, (_, idx) => ({ json: { index: idx } }));

	const mockNode: INode = {
		id: 'node-appflowy-1',
		name: 'AppFlowy',
		type: 'n8n-nodes-appflowy.appFlowy',
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	};

	const ctx = {
		getInputData: () => items,
		getCredentials: async () => options.credentials ?? SAMPLE_CREDS,
		getNodeParameter: (name: string, itemIndex: number, fallback?: unknown) => {
			const bag = options.paramsByItem[itemIndex] ?? {};
			return name in bag ? bag[name] : fallback;
		},
		continueOnFail: () => Boolean(options.continueOnFail),
		getNode: () => mockNode,
		helpers: {
			httpRequest: async (req: IHttpRequestOptions) => {
				recordedRequests.push(req);
				return options.httpResponder(req);
			},
		},
	} as unknown as IExecuteFunctions;

	return { ctx, recordedRequests };
}

test('AppFlowy.execute fans out array responses from workspace:list with pairedItem tracking', async () => {
	const node = new AppFlowy();
	const { ctx, recordedRequests } = createMockExecuteContext({
		paramsByItem: [
			{
				resource: 'workspace',
				operation: 'list',
				includeMemberCount: true,
				includeRole: false,
			},
		],
		httpResponder: async () => ({
			code: 0,
			message: '',
			data: [
				{ workspace_id: WS_ID, workspace_name: 'Engineering' },
				{ workspace_id: DB_ID, workspace_name: 'Personal' },
			],
		}),
	});

	const [output] = await node.execute.call(ctx);
	assert.equal(recordedRequests.length, 1);
	assert.equal(recordedRequests[0].method, 'GET');
	assert.equal(recordedRequests[0].url, 'https://beta.appflowy.cloud/api/workspace');
	assert.equal(output.length, 2);
	assert.equal(output[0].json.workspace_name, 'Engineering');
	assert.equal(output[1].json.workspace_name, 'Personal');
	assert.deepEqual(output[1].pairedItem, { item: 0 });
});

test('AppFlowy.execute wraps scalar row ID returned by database:upsertRow into { data } item', async () => {
	const node = new AppFlowy();
	const { ctx, recordedRequests } = createMockExecuteContext({
		paramsByItem: [
			{
				resource: 'database',
				operation: 'upsertRow',
				workspaceId: WS_ID,
				databaseId: DB_ID,
				preHash: 'ticket-731',
				cells: '{"Title":"n8n integration"}',
				document: 'Synced from workflow',
			},
		],
		httpResponder: async () => ({
			code: 0,
			message: '',
			data: '9f8c7d6e-5b4a-3210-9876-543210fedcba',
		}),
	});

	const [output] = await node.execute.call(ctx);
	assert.equal(recordedRequests[0].method, 'PUT');
	assert.deepEqual(output[0].json, { data: '9f8c7d6e-5b4a-3210-9876-543210fedcba' });
});

test('AppFlowy.execute redacts tokens and surfaces 429 rateLimit metadata when continueOnFail is true', async () => {
	const node = new AppFlowy();
	const { ctx } = createMockExecuteContext({
		continueOnFail: true,
		paramsByItem: [
			{
				resource: 'page',
				operation: 'appendBlocks',
				workspaceId: WS_ID,
				viewId: VIEW_ID,
				contentMode: 'paragraph',
				paragraphText: 'Hello',
			},
		],
		httpResponder: async () => {
			throw {
				statusCode: 429,
				message: `Rate limit hit for Authorization: Bearer ${SAMPLE_CREDS.accessToken}`,
				response: {
					headers: {
						'Retry-After': '30',
						'X-RateLimit-Limit': '60',
						'X-RateLimit-Remaining': '0',
					},
				},
			};
		},
	});

	const [output] = await node.execute.call(ctx);
	assert.equal(output.length, 1);
	const itemJson = output[0].json as Record<string, unknown>;
	assert.equal(itemJson.statusCode, 429);
	assert.equal(String(itemJson.error).includes(SAMPLE_CREDS.accessToken), false);
	assert.match(String(itemJson.error), /Retry after 30s/);
	assert.deepEqual(itemJson.rateLimit, {
		statusCode: 429,
		retryAfterSeconds: 30,
		retryAfterRaw: '30',
		limit: 60,
		remaining: 0,
		reset: null,
	});
});

test('AppFlowy.execute throws redacted NodeOperationError when continueOnFail is false', async () => {
	const node = new AppFlowy();
	const { ctx } = createMockExecuteContext({
		continueOnFail: false,
		paramsByItem: [
			{
				resource: 'database',
				operation: 'list',
				workspaceId: WS_ID,
			},
		],
		httpResponder: async () => {
			throw {
				statusCode: 401,
				message: `Unauthorized token ${SAMPLE_CREDS.accessToken}`,
			};
		},
	});

	await assert.rejects(
		() => node.execute.call(ctx),
		(err: unknown) => {
			assert.ok(err instanceof Error);
			assert.equal(err.message.includes(SAMPLE_CREDS.accessToken), false);
			assert.match(err.message, /HTTP 401/);
			assert.match(err.message, /\[REDACTED\]/);
			return true;
		},
	);
});

test('AppFlowy.execute requires non-empty accessToken in credentials', () => {
	assert.throws(
		() =>
			buildAppFlowyRequest(
				{ baseUrl: 'https://beta.appflowy.cloud', accessToken: '   ' },
				{ resource: 'workspace', operation: 'list' },
			),
		/Access Token is required/i,
	);
});

test('AppFlowy node description exposes workspace, database, and page resources cleanly', () => {
	const node = new AppFlowy();
	assert.equal(node.description.name, 'appFlowy');
	assert.equal(node.description.icon, 'file:appflowy.svg');
	const resourceProp = node.description.properties.find((p) => p.name === 'resource');
	assert.ok(resourceProp && 'options' in resourceProp && Array.isArray(resourceProp.options));
	const values = resourceProp.options.map((o) => ('value' in o ? o.value : ''));
	assert.deepEqual(values, ['workspace', 'database', 'page']);
});

test('AppFlowy.execute processes multi-item batches across page:create and database:createRow', async () => {
	const node = new AppFlowy();
	const { ctx, recordedRequests } = createMockExecuteContext({
		paramsByItem: [
			{
				resource: 'page',
				operation: 'create',
				workspaceId: WS_ID,
				parentViewId: VIEW_ID,
				layout: VIEW_LAYOUT.Document,
				name: 'Meeting Notes',
				pageData: '',
			},
			{
				resource: 'database',
				operation: 'createRow',
				workspaceId: WS_ID,
				databaseId: DB_ID,
				cells: '{"Name":"Follow up"}',
				document: 'Action items',
			},
		],
		httpResponder: async (req) => {
			if (req.url.endsWith('/page-view')) {
				return { code: 0, message: '', data: { view_id: 'created-page-uuid' } };
			}
			return { code: 0, message: '', data: 'created-row-uuid' };
		},
	});

	const [output] = await node.execute.call(ctx);
	assert.equal(recordedRequests.length, 2);
	assert.equal(output.length, 2);
	assert.deepEqual(output[0].json, { view_id: 'created-page-uuid' });
	assert.deepEqual(output[0].pairedItem, { item: 0 });
	assert.deepEqual(output[1].json, { data: 'created-row-uuid' });
	assert.deepEqual(output[1].pairedItem, { item: 1 });
});

test('AppFlowy.execute surfaces AppResponse non-zero error codes cleanly on continueOnFail', async () => {
	const node = new AppFlowy();
	const { ctx } = createMockExecuteContext({
		continueOnFail: true,
		paramsByItem: [
			{
				resource: 'workspace',
				operation: 'getFolder',
				workspaceId: WS_ID,
				depth: 2,
				rootViewId: '',
			},
		],
		httpResponder: async () => ({
			code: -2,
			message: `Workspace not found for token ${SAMPLE_CREDS.accessToken}`,
		}),
	});

	const [output] = await node.execute.call(ctx);
	assert.equal(output.length, 1);
	const itemJson = output[0].json as Record<string, unknown>;
	assert.equal(itemJson.appFlowyCode, -2);
	assert.equal(String(itemJson.error).includes(SAMPLE_CREDS.accessToken), false);
	assert.match(String(itemJson.error), /code -2/);
	assert.match(String(itemJson.error), /\[REDACTED\]/);
});
