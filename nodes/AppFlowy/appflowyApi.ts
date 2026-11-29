export type AppFlowyResource = 'workspace' | 'database' | 'page';

export type WorkspaceOperation = 'list' | 'getFolder' | 'inviteMember';
export type DatabaseOperation =
	| 'list'
	| 'getFields'
	| 'listRowIds'
	| 'listRowDetails'
	| 'listUpdatedRowIds'
	| 'createRow'
	| 'upsertRow';
export type PageOperation = 'create' | 'get' | 'appendBlocks';

export type AppFlowyOperation = WorkspaceOperation | DatabaseOperation | PageOperation;

export type AppFlowyHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type AFRole = 'Owner' | 'Member' | 'Guest';

/**
 * Matches `ViewLayout` (`#[repr(u8)]` / `serde_repr`) in
 * `AppFlowy-IO/AppFlowy-Cloud`: `libs/shared-entity/src/dto/workspace_dto.rs`.
 */
export const VIEW_LAYOUT = {
	Document: 0,
	Grid: 1,
	Board: 2,
	Calendar: 3,
	Chat: 4,
} as const;

export type ViewLayoutCode = (typeof VIEW_LAYOUT)[keyof typeof VIEW_LAYOUT];

/**
 * Matches `SerdeBlock` in
 * `AppFlowy-IO/AppFlowy-Cloud`: `libs/workspace-template/src/document/parser.rs`.
 */
export interface SerdeBlock {
	type: string;
	data?: Record<string, unknown>;
	children?: SerdeBlock[];
}

export interface AppFlowyCredentials {
	baseUrl: string;
	accessToken: string;
}

export interface AppFlowyRequestSpec {
	method: AppFlowyHttpMethod;
	url: string;
	qs?: Record<string, string | number | boolean>;
	body?: unknown;
	headers: Record<string, string>;
}

export interface RateLimitMetadata {
	statusCode: number;
	retryAfterSeconds: number | null;
	retryAfterRaw: string | null;
	limit: number | null;
	remaining: number | null;
	reset: string | null;
}

export interface FormattedAppFlowyError {
	message: string;
	statusCode?: number;
	appFlowyCode?: number;
	rateLimit?: RateLimitMetadata;
}

export class AppFlowyApiError extends Error {
	readonly statusCode?: number;
	readonly appFlowyCode?: number;
	readonly rateLimit?: RateLimitMetadata;

	constructor(details: FormattedAppFlowyError) {
		super(details.message);
		this.name = 'AppFlowyApiError';
		this.statusCode = details.statusCode;
		this.appFlowyCode = details.appFlowyCode;
		this.rateLimit = details.rateLimit;
	}
}

export type AppFlowyOperationInput =
	| {
			resource: 'workspace';
			operation: 'list';
			includeMemberCount?: boolean;
			includeRole?: boolean;
	  }
	| {
			resource: 'workspace';
			operation: 'getFolder';
			workspaceId: string;
			depth?: number;
			rootViewId?: string;
	  }
	| {
			resource: 'workspace';
			operation: 'inviteMember';
			workspaceId: string;
			email: string;
			role: AFRole;
			skipEmailSend?: boolean;
			waitEmailSend?: boolean;
	  }
	| {
			resource: 'database';
			operation: 'list';
			workspaceId: string;
	  }
	| {
			resource: 'database';
			operation: 'getFields';
			workspaceId: string;
			databaseId: string;
	  }
	| {
			resource: 'database';
			operation: 'listRowIds';
			workspaceId: string;
			databaseId: string;
	  }
	| {
			resource: 'database';
			operation: 'listRowDetails';
			workspaceId: string;
			databaseId: string;
			rowIds: string;
			withDoc?: boolean;
	  }
	| {
			resource: 'database';
			operation: 'listUpdatedRowIds';
			workspaceId: string;
			databaseId: string;
			after?: string;
	  }
	| {
			resource: 'database';
			operation: 'createRow';
			workspaceId: string;
			databaseId: string;
			cells: unknown;
			document?: string;
	  }
	| {
			resource: 'database';
			operation: 'upsertRow';
			workspaceId: string;
			databaseId: string;
			preHash: string;
			cells: unknown;
			document?: string;
	  }
	| {
			resource: 'page';
			operation: 'create';
			workspaceId: string;
			parentViewId: string;
			layout: ViewLayoutCode;
			name?: string;
			pageData?: unknown;
			viewId?: string;
			collabId?: string;
	  }
	| {
			resource: 'page';
			operation: 'get';
			workspaceId: string;
			viewId: string;
	  }
	| {
			resource: 'page';
			operation: 'appendBlocks';
			workspaceId: string;
			viewId: string;
			contentMode: 'paragraph' | 'blocksJson';
			paragraphText?: string;
			blocksJson?: unknown;
	  };

const REDACTED = '[REDACTED]';
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]*\b/g;
const BEARER_PATTERN = /(Bearer\s+)[^\s"',;}\]]+/gi;
const ACCESS_TOKEN_JSON_PATTERN = /("access_?[Tt]oken"\s*:\s*")[^"]+(")/g;

/**
 * Validates and normalizes an AppFlowy Cloud base URL.
 */
export function normalizeBaseUrl(rawBaseUrl: string): string {
	const trimmed = typeof rawBaseUrl === 'string' ? rawBaseUrl.trim() : '';
	if (!trimmed) {
		throw new Error('AppFlowy Base URL is required.');
	}

	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		throw new Error('AppFlowy Base URL must be a valid http(s) URL.');
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		throw new Error('AppFlowy Base URL must use http:// or https://.');
	}

	if (parsed.username || parsed.password) {
		throw new Error('AppFlowy Base URL must not embed credentials.');
	}

	if (parsed.search || parsed.hash) {
		throw new Error('AppFlowy Base URL must not contain query parameters or fragments.');
	}

	const normalizedPath = parsed.pathname.replace(/\/+$/, '');
	return `${parsed.origin}${normalizedPath}`;
}

/**
 * Encodes a single URL path segment and rejects blank values so path
 * delimiters (`/`, `..`, `?`, `#`) cannot break route boundaries.
 */
export function encodePathSegment(paramName: string, rawValue: string): string {
	const trimmed = typeof rawValue === 'string' ? rawValue.trim() : '';
	if (!trimmed) {
		throw new Error(`Parameter "${paramName}" is required and cannot be empty.`);
	}
	if (trimmed === '.' || trimmed === '..') {
		throw new Error(`Parameter "${paramName}" cannot be a relative path dot-segment.`);
	}
	return encodeURIComponent(trimmed);
}

/**
 * Scrubs Bearer tokens, exact secret values, and JWTs from strings prior to logging or error surfacing.
 */
export function redactSecret(input: string, secret?: string): string {
	let output = input;
	if (secret && secret.trim().length > 0) {
		const trimmed = secret.trim();
		output = output.split(trimmed).join(REDACTED);
		const encoded = encodeURIComponent(trimmed);
		if (encoded !== trimmed) {
			output = output.split(encoded).join(REDACTED);
		}
	}
	output = output.replace(BEARER_PATTERN, `$1${REDACTED}`);
	output = output.replace(JWT_PATTERN, REDACTED);
	output = output.replace(ACCESS_TOKEN_JSON_PATTERN, `$1${REDACTED}$2`);
	return output;
}

export function parseJsonObject(raw: unknown, fieldName: string): Record<string, unknown> {
	if (raw === undefined || raw === null || raw === '') {
		return {};
	}

	let parsed: unknown = raw;
	if (typeof raw === 'string') {
		try {
			parsed = JSON.parse(raw);
		} catch {
			throw new Error(`Parameter "${fieldName}" must be valid JSON.`);
		}
	}

	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		throw new Error(`Parameter "${fieldName}" must be a JSON object.`);
	}

	return parsed as Record<string, unknown>;
}

export function buildParagraphBlock(text: string): SerdeBlock {
	if (typeof text !== 'string' || text.length === 0) {
		throw new Error('Parameter "paragraphText" is required when appending a paragraph.');
	}
	return {
		type: 'paragraph',
		data: {
			delta: [
				{
					insert: text,
				},
			],
		},
	};
}

export function parseBlocksInput(raw: unknown): SerdeBlock[] {
	let parsed: unknown = raw;
	if (typeof raw === 'string') {
		const trimmed = raw.trim();
		if (!trimmed) {
			throw new Error('Parameter "blocksJson" must be a non-empty JSON array of blocks.');
		}
		try {
			parsed = JSON.parse(trimmed);
		} catch {
			throw new Error('Parameter "blocksJson" must be valid JSON.');
		}
	}

	if (!Array.isArray(parsed) || parsed.length === 0) {
		throw new Error('Parameter "blocksJson" must be a non-empty JSON array of SerdeBlock objects.');
	}

	const blocks: SerdeBlock[] = [];
	for (let i = 0; i < parsed.length; i += 1) {
		const entry = parsed[i];
		if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
			throw new Error(`Block at index ${i} must be an object with a "type" string field.`);
		}
		const candidate = entry as Record<string, unknown>;
		if (typeof candidate.type !== 'string' || candidate.type.trim().length === 0) {
			throw new Error(`Block at index ${i} is missing a non-empty string "type" field.`);
		}
		if (
			candidate.data !== undefined &&
			(typeof candidate.data !== 'object' ||
				candidate.data === null ||
				Array.isArray(candidate.data))
		) {
			throw new Error(`Block at index ${i} must have an object "data" field when provided.`);
		}
		if (candidate.children !== undefined && !Array.isArray(candidate.children)) {
			throw new Error(`Block at index ${i} must have an array "children" field when provided.`);
		}
		blocks.push({
			type: candidate.type,
			...(candidate.data !== undefined ? { data: candidate.data as Record<string, unknown> } : {}),
			...(candidate.children !== undefined ? { children: candidate.children as SerdeBlock[] } : {}),
		});
	}

	return blocks;
}

export function parseCommaSeparatedIds(raw: string, fieldName: string): string {
	const parts = (typeof raw === 'string' ? raw : '')
		.split(',')
		.map((part) => part.trim())
		.filter((part) => part.length > 0);
	if (parts.length === 0) {
		throw new Error(`Parameter "${fieldName}" must contain at least one ID.`);
	}
	return parts.join(',');
}

function getCaseInsensitiveHeader(
	headers: Record<string, unknown> | undefined,
	name: string,
): string | null {
	if (!headers) {
		return null;
	}
	const target = name.toLowerCase();
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === target && value !== undefined && value !== null) {
			if (Array.isArray(value)) {
				return value.length > 0 ? String(value[0]) : null;
			}
			return String(value);
		}
	}
	return null;
}

function parseFiniteNonNegativeInt(raw: string | null): number | null {
	if (raw === null) {
		return null;
	}
	const trimmed = raw.trim();
	if (!/^\d+$/.test(trimmed)) {
		return null;
	}
	const parsed = Number.parseInt(trimmed, 10);
	return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseRetryAfterSeconds(raw: string | null, nowMs: number): number | null {
	if (raw === null) {
		return null;
	}
	const trimmed = raw.trim();
	if (!trimmed) {
		return null;
	}
	const numeric = parseFiniteNonNegativeInt(trimmed);
	if (numeric !== null) {
		return numeric;
	}
	const parsedDateMs = Date.parse(trimmed);
	if (Number.isNaN(parsedDateMs)) {
		return null;
	}
	return Math.max(0, Math.ceil((parsedDateMs - nowMs) / 1000));
}

function extractStatusCode(error: unknown): number | undefined {
	if (typeof error !== 'object' || error === null) {
		return undefined;
	}
	const record = error as Record<string, unknown>;
	const response =
		typeof record.response === 'object' && record.response !== null
			? (record.response as Record<string, unknown>)
			: undefined;

	const candidates = [
		record.statusCode,
		record.status,
		record.httpCode,
		response?.statusCode,
		response?.status,
	];

	for (const candidate of candidates) {
		if (typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= 100) {
			return candidate;
		}
		if (typeof candidate === 'string' && /^\d{3}$/.test(candidate.trim())) {
			return Number.parseInt(candidate.trim(), 10);
		}
	}
	return undefined;
}

function extractHeaders(error: unknown): Record<string, unknown> | undefined {
	if (typeof error !== 'object' || error === null) {
		return undefined;
	}
	const record = error as Record<string, unknown>;
	const response =
		typeof record.response === 'object' && record.response !== null
			? (record.response as Record<string, unknown>)
			: undefined;
	const candidate = response?.headers ?? record.headers;
	if (typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate)) {
		return candidate as Record<string, unknown>;
	}
	return undefined;
}

/**
 * Extracts HTTP 429 rate-limit metadata (`Retry-After`, `X-RateLimit-*`) from an error object.
 */
export function extractRateLimitMetadata(
	error: unknown,
	nowMs: number = Date.now(),
): RateLimitMetadata | null {
	const statusCode = extractStatusCode(error);
	if (statusCode !== 429) {
		return null;
	}

	const headers = extractHeaders(error);
	const retryAfterRaw = getCaseInsensitiveHeader(headers, 'retry-after');
	const limitRaw = getCaseInsensitiveHeader(headers, 'x-ratelimit-limit');
	const remainingRaw = getCaseInsensitiveHeader(headers, 'x-ratelimit-remaining');
	const resetRaw = getCaseInsensitiveHeader(headers, 'x-ratelimit-reset');

	return {
		statusCode: 429,
		retryAfterSeconds: parseRetryAfterSeconds(retryAfterRaw, nowMs),
		retryAfterRaw,
		limit: parseFiniteNonNegativeInt(limitRaw),
		remaining: parseFiniteNonNegativeInt(remainingRaw),
		reset: resetRaw,
	};
}

/**
 * Normalizes errors from AppFlowy Cloud HTTP calls, redacting any token material
 * and attaching structured HTTP 429 retry metadata when rate-limited.
 */
export function formatAppFlowyError(
	error: unknown,
	secret?: string,
	nowMs: number = Date.now(),
): FormattedAppFlowyError {
	if (error instanceof AppFlowyApiError) {
		return {
			message: redactSecret(error.message, secret),
			statusCode: error.statusCode,
			appFlowyCode: error.appFlowyCode,
			rateLimit: error.rateLimit,
		};
	}

	const statusCode = extractStatusCode(error);
	const rateLimit = extractRateLimitMetadata(error, nowMs) ?? undefined;

	let rawMessage = 'AppFlowy Cloud request failed.';
	if (error instanceof Error && error.message) {
		rawMessage = error.message;
	} else if (typeof error === 'object' && error !== null) {
		const record = error as Record<string, unknown>;
		if (typeof record.message === 'string' && record.message.trim().length > 0) {
			rawMessage = record.message;
		}
	} else if (typeof error === 'string' && error.trim().length > 0) {
		rawMessage = error;
	}

	const sanitized = redactSecret(rawMessage, secret);
	if (rateLimit) {
		const retryHint =
			rateLimit.retryAfterSeconds !== null
				? ` Retry after ${rateLimit.retryAfterSeconds}s.`
				: '';
		return {
			message: `AppFlowy Cloud rate limit exceeded (HTTP 429).${retryHint} ${sanitized}`.trim(),
			statusCode: 429,
			rateLimit,
		};
	}

	return {
		message: statusCode ? `AppFlowy Cloud HTTP ${statusCode}: ${sanitized}` : sanitized,
		statusCode,
	};
}

/**
 * Unwraps AppFlowy Cloud's `AppResponse<T>` JSON envelope (`{ code, message, data }`)
 * verified in `libs/shared-entity/src/response.rs`.
 */
export function unwrapAppFlowyResponse(payload: unknown): unknown {
	if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
		return payload;
	}

	const record = payload as Record<string, unknown>;
	if (typeof record.code === 'number') {
		if (record.code !== 0) {
			const detail =
				typeof record.message === 'string' && record.message.trim().length > 0
					? record.message.trim()
					: 'AppFlowy Cloud returned a non-zero error code.';
			throw new AppFlowyApiError({
				message: `AppFlowy Cloud API error (code ${record.code}): ${detail}`,
				appFlowyCode: record.code,
			});
		}

		if ('data' in record && record.data !== undefined) {
			return record.data;
		}

		return {
			ok: true,
			code: record.code,
			message: typeof record.message === 'string' ? record.message : '',
		};
	}

	return payload;
}

/**
 * Builds an exact AppFlowy Cloud HTTP request specification verified against
 * `AppFlowy-IO/AppFlowy-Cloud` (`src/api/workspace.rs`, `libs/shared-entity/src/dto/workspace_dto.rs`).
 */
export function buildAppFlowyRequest(
	credentials: AppFlowyCredentials,
	input: AppFlowyOperationInput,
): AppFlowyRequestSpec {
	const baseUrl = normalizeBaseUrl(credentials.baseUrl);
	const accessToken = typeof credentials.accessToken === 'string' ? credentials.accessToken.trim() : '';
	if (!accessToken) {
		throw new Error('AppFlowy Access Token is required.');
	}

	const headers: Record<string, string> = {
		Authorization: `Bearer ${accessToken}`,
		Accept: 'application/json',
	};

	switch (input.resource) {
		case 'workspace': {
			switch (input.operation) {
				case 'list': {
					const qs: Record<string, string | number | boolean> = {};
					if (input.includeMemberCount !== undefined) {
						qs.include_member_count = input.includeMemberCount;
					}
					if (input.includeRole !== undefined) {
						qs.include_role = input.includeRole;
					}
					return {
						method: 'GET',
						url: `${baseUrl}/api/workspace`,
						...(Object.keys(qs).length > 0 ? { qs } : {}),
						headers,
					};
				}

				case 'getFolder': {
					const wsId = encodePathSegment('workspaceId', input.workspaceId);
					const qs: Record<string, string | number | boolean> = {};
					if (input.depth !== undefined) {
						if (!Number.isInteger(input.depth) || input.depth < 1) {
							throw new Error('Parameter "depth" must be a positive integer.');
						}
						qs.depth = input.depth;
					}
					if (input.rootViewId && input.rootViewId.trim().length > 0) {
						qs.root_view_id = input.rootViewId.trim();
					}
					return {
						method: 'GET',
						url: `${baseUrl}/api/workspace/${wsId}/folder`,
						...(Object.keys(qs).length > 0 ? { qs } : {}),
						headers,
					};
				}

				case 'inviteMember': {
					const wsId = encodePathSegment('workspaceId', input.workspaceId);
					const email = typeof input.email === 'string' ? input.email.trim() : '';
					if (!email || !email.includes('@')) {
						throw new Error('Parameter "email" must be a valid email address.');
					}
					return {
						method: 'POST',
						url: `${baseUrl}/api/workspace/${wsId}/invite`,
						headers: { ...headers, 'Content-Type': 'application/json' },
						body: [
							{
								email,
								role: input.role,
								skip_email_send: Boolean(input.skipEmailSend),
								wait_email_send: Boolean(input.waitEmailSend),
							},
						],
					};
				}
			}
			break;
		}

		case 'database': {
			const wsId = encodePathSegment('workspaceId', input.workspaceId);
			switch (input.operation) {
				case 'list':
					return {
						method: 'GET',
						url: `${baseUrl}/api/workspace/${wsId}/database`,
						headers,
					};

				case 'getFields': {
					const dbId = encodePathSegment('databaseId', input.databaseId);
					return {
						method: 'GET',
						url: `${baseUrl}/api/workspace/${wsId}/database/${dbId}/fields`,
						headers,
					};
				}

				case 'listRowIds': {
					const dbId = encodePathSegment('databaseId', input.databaseId);
					return {
						method: 'GET',
						url: `${baseUrl}/api/workspace/${wsId}/database/${dbId}/row`,
						headers,
					};
				}

				case 'listRowDetails': {
					const dbId = encodePathSegment('databaseId', input.databaseId);
					const ids = parseCommaSeparatedIds(input.rowIds, 'rowIds');
					const qs: Record<string, string | number | boolean> = { ids };
					if (input.withDoc !== undefined) {
						qs.with_doc = input.withDoc;
					}
					return {
						method: 'GET',
						url: `${baseUrl}/api/workspace/${wsId}/database/${dbId}/row/detail`,
						qs,
						headers,
					};
				}

				case 'listUpdatedRowIds': {
					const dbId = encodePathSegment('databaseId', input.databaseId);
					const qs: Record<string, string | number | boolean> = {};
					if (input.after && input.after.trim().length > 0) {
						const parsed = Date.parse(input.after.trim());
						if (Number.isNaN(parsed)) {
							throw new Error('Parameter "after" must be a valid ISO-8601 / RFC3339 timestamp.');
						}
						qs.after = input.after.trim();
					}
					return {
						method: 'GET',
						url: `${baseUrl}/api/workspace/${wsId}/database/${dbId}/row/updated`,
						...(Object.keys(qs).length > 0 ? { qs } : {}),
						headers,
					};
				}

				case 'createRow': {
					const dbId = encodePathSegment('databaseId', input.databaseId);
					const cells = parseJsonObject(input.cells, 'cells');
					const body: Record<string, unknown> = { cells };
					if (input.document !== undefined && input.document !== '') {
						body.document = input.document;
					}
					return {
						method: 'POST',
						url: `${baseUrl}/api/workspace/${wsId}/database/${dbId}/row`,
						headers: { ...headers, 'Content-Type': 'application/json' },
						body,
					};
				}

				case 'upsertRow': {
					const dbId = encodePathSegment('databaseId', input.databaseId);
					const preHash = typeof input.preHash === 'string' ? input.preHash.trim() : '';
					if (!preHash) {
						throw new Error('Parameter "preHash" is required to deterministically upsert a row.');
					}
					const cells = parseJsonObject(input.cells, 'cells');
					const body: Record<string, unknown> = {
						pre_hash: preHash,
						cells,
					};
					if (input.document !== undefined && input.document !== '') {
						body.document = input.document;
					}
					return {
						method: 'PUT',
						url: `${baseUrl}/api/workspace/${wsId}/database/${dbId}/row`,
						headers: { ...headers, 'Content-Type': 'application/json' },
						body,
					};
				}
			}
			break;
		}

		case 'page': {
			const wsId = encodePathSegment('workspaceId', input.workspaceId);
			switch (input.operation) {
				case 'create': {
					const parentViewId =
						typeof input.parentViewId === 'string' ? input.parentViewId.trim() : '';
					if (!parentViewId) {
						throw new Error('Parameter "parentViewId" is required.');
					}
					const body: Record<string, unknown> = {
						parent_view_id: parentViewId,
						layout: input.layout,
					};
					if (input.name && input.name.trim().length > 0) {
						body.name = input.name.trim();
					}
					if (input.pageData !== undefined && input.pageData !== '') {
						body.page_data = parseJsonObject(input.pageData, 'pageData');
					}
					if (input.viewId && input.viewId.trim().length > 0) {
						body.view_id = input.viewId.trim();
					}
					if (input.collabId && input.collabId.trim().length > 0) {
						body.collab_id = input.collabId.trim();
					}
					return {
						method: 'POST',
						url: `${baseUrl}/api/workspace/${wsId}/page-view`,
						headers: { ...headers, 'Content-Type': 'application/json' },
						body,
					};
				}

				case 'get': {
					const viewId = encodePathSegment('viewId', input.viewId);
					return {
						method: 'GET',
						url: `${baseUrl}/api/workspace/${wsId}/page-view/${viewId}`,
						headers,
					};
				}

				case 'appendBlocks': {
					const viewId = encodePathSegment('viewId', input.viewId);
					const blocks =
						input.contentMode === 'paragraph'
							? [buildParagraphBlock(input.paragraphText ?? '')]
							: parseBlocksInput(input.blocksJson);
					return {
						method: 'POST',
						url: `${baseUrl}/api/workspace/${wsId}/page-view/${viewId}/append-block`,
						headers: { ...headers, 'Content-Type': 'application/json' },
						body: { blocks },
					};
				}
			}
			break;
		}
	}

	throw new Error('Unsupported AppFlowy resource/operation combination.');
}
