import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	buildAppFlowyRequest,
	formatAppFlowyError,
	unwrapAppFlowyResponse,
	VIEW_LAYOUT,
	type AFRole,
	type AppFlowyCredentials,
	type AppFlowyOperationInput,
	type AppFlowyResource,
	type DatabaseOperation,
	type PageOperation,
	type ViewLayoutCode,
	type WorkspaceOperation,
} from './appflowyApi';

export class AppFlowy implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'AppFlowy',
		name: 'appFlowy',
		icon: 'file:appflowy.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description: 'Interact with AppFlowy Cloud and self-hosted AppFlowy workspaces, databases, and pages',
		defaults: {
			name: 'AppFlowy',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'appFlowyApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Workspace',
						value: 'workspace',
					},
					{
						name: 'Database',
						value: 'database',
					},
					{
						name: 'Page',
						value: 'page',
					},
				],
				default: 'workspace',
			},

			// ------------------------------------------------------------------
			// Workspace operations
			// ------------------------------------------------------------------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['workspace'],
					},
				},
				options: [
					{
						name: 'List Workspaces',
						value: 'list',
						description: 'List workspaces accessible to the authenticated user (GET /api/workspace)',
						action: 'List workspaces',
					},
					{
						name: 'Get Folder Views',
						value: 'getFolder',
						description:
							'Retrieve the workspace folder/view hierarchy (GET /api/workspace/{workspace_id}/folder)',
						action: 'Get workspace folder views',
					},
					{
						name: 'Invite Member',
						value: 'inviteMember',
						description:
							'Invite a member by email to a workspace (POST /api/workspace/{workspace_id}/invite)',
						action: 'Invite workspace member',
					},
				],
				default: 'list',
			},

			// ------------------------------------------------------------------
			// Database operations
			// ------------------------------------------------------------------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['database'],
					},
				},
				options: [
					{
						name: 'List Databases',
						value: 'list',
						description:
							'List all databases in a workspace (GET /api/workspace/{workspace_id}/database)',
						action: 'List databases',
					},
					{
						name: 'Get Fields',
						value: 'getFields',
						description:
							'Retrieve database field schema definitions (GET /api/workspace/{workspace_id}/database/{database_id}/fields)',
						action: 'Get database fields',
					},
					{
						name: 'List Row IDs',
						value: 'listRowIds',
						description:
							'List row IDs in a database (GET /api/workspace/{workspace_id}/database/{database_id}/row)',
						action: 'List database row IDs',
					},
					{
						name: 'Get Row Details',
						value: 'listRowDetails',
						description:
							'Fetch full cell values and optional markdown docs for row IDs (GET /api/workspace/{workspace_id}/database/{database_id}/row/detail)',
						action: 'Get database row details',
					},
					{
						name: 'List Updated Row IDs',
						value: 'listUpdatedRowIds',
						description:
							'List rows updated after a timestamp (GET /api/workspace/{workspace_id}/database/{database_id}/row/updated)',
						action: 'List updated database rows',
					},
					{
						name: 'Create Row',
						value: 'createRow',
						description:
							'Insert a new row into a database (POST /api/workspace/{workspace_id}/database/{database_id}/row)',
						action: 'Create database row',
					},
					{
						name: 'Upsert Row',
						value: 'upsertRow',
						description:
							'Create or update a row deterministically by pre_hash key (PUT /api/workspace/{workspace_id}/database/{database_id}/row)',
						action: 'Upsert database row',
					},
				],
				default: 'list',
			},

			// ------------------------------------------------------------------
			// Page operations
			// ------------------------------------------------------------------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['page'],
					},
				},
				options: [
					{
						name: 'Create Page',
						value: 'create',
						description:
							'Create a new page view under a parent space/folder view (POST /api/workspace/{workspace_id}/page-view)',
						action: 'Create page',
					},
					{
						name: 'Get Page',
						value: 'get',
						description:
							'Retrieve page view metadata and collab payload (GET /api/workspace/{workspace_id}/page-view/{view_id})',
						action: 'Get page',
					},
					{
						name: 'Append Blocks',
						value: 'appendBlocks',
						description:
							'Append paragraph text or SerdeBlock items to a page (POST /api/workspace/{workspace_id}/page-view/{view_id}/append-block)',
						action: 'Append blocks to page',
					},
				],
				default: 'create',
			},

			// ------------------------------------------------------------------
			// Shared Workspace ID
			// ------------------------------------------------------------------
			{
				displayName: 'Workspace ID',
				name: 'workspaceId',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'e.g. 550e8400-e29b-41d4-a716-446655440000',
				description: 'UUID of the target AppFlowy workspace',
				displayOptions: {
					show: {
						resource: ['database', 'page'],
					},
				},
			},
			{
				displayName: 'Workspace ID',
				name: 'workspaceId',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'e.g. 550e8400-e29b-41d4-a716-446655440000',
				description: 'UUID of the target AppFlowy workspace',
				displayOptions: {
					show: {
						resource: ['workspace'],
						operation: ['getFolder', 'inviteMember'],
					},
				},
			},

			// ------------------------------------------------------------------
			// Workspace: List options
			// ------------------------------------------------------------------
			{
				displayName: 'Include Member Count',
				name: 'includeMemberCount',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						resource: ['workspace'],
						operation: ['list'],
					},
				},
				description: 'Whether to include member_count on each returned workspace',
			},
			{
				displayName: 'Include Role',
				name: 'includeRole',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						resource: ['workspace'],
						operation: ['list'],
					},
				},
				description: 'Whether to include the authenticated user role on each workspace',
			},

			// ------------------------------------------------------------------
			// Workspace: Get Folder options
			// ------------------------------------------------------------------
			{
				displayName: 'Depth',
				name: 'depth',
				type: 'number',
				typeOptions: {
					minValue: 1,
					numberPrecision: 0,
				},
				default: 2,
				displayOptions: {
					show: {
						resource: ['workspace'],
						operation: ['getFolder'],
					},
				},
				description: 'Depth of the recursive folder/view tree to fetch (server default is 1)',
			},
			{
				displayName: 'Root View ID',
				name: 'rootViewId',
				type: 'string',
				default: '',
				displayOptions: {
					show: {
						resource: ['workspace'],
						operation: ['getFolder'],
					},
				},
				description: 'Optional root view UUID (defaults to workspace root when omitted)',
			},

			// ------------------------------------------------------------------
			// Workspace: Invite Member options
			// ------------------------------------------------------------------
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'teammate@example.com',
				displayOptions: {
					show: {
						resource: ['workspace'],
						operation: ['inviteMember'],
					},
				},
				description: 'Email address of the user to invite to the workspace',
			},
			{
				displayName: 'Role',
				name: 'role',
				type: 'options',
				options: [
					{ name: 'Member', value: 'Member' },
					{ name: 'Owner', value: 'Owner' },
					{ name: 'Guest', value: 'Guest' },
				],
				default: 'Member',
				displayOptions: {
					show: {
						resource: ['workspace'],
						operation: ['inviteMember'],
					},
				},
				description: 'AFRole assigned to the invited workspace member',
			},
			{
				displayName: 'Skip Email Send',
				name: 'skipEmailSend',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						resource: ['workspace'],
						operation: ['inviteMember'],
					},
				},
				description: 'Whether to create the invitation without sending an email notification',
			},

			// ------------------------------------------------------------------
			// Database parameters
			// ------------------------------------------------------------------
			{
				displayName: 'Database ID',
				name: 'databaseId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: {
					show: {
						resource: ['database'],
						operation: [
							'getFields',
							'listRowIds',
							'listRowDetails',
							'listUpdatedRowIds',
							'createRow',
							'upsertRow',
						],
					},
				},
				description: 'UUID of the AppFlowy database (returned by Database: List Databases)',
			},
			{
				displayName: 'Row IDs',
				name: 'rowIds',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'uuid-1,uuid-2',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['listRowDetails'],
					},
				},
				description: 'Comma-separated database row UUIDs to fetch details for',
			},
			{
				displayName: 'Include Row Document (Markdown)',
				name: 'withDoc',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['listRowDetails'],
					},
				},
				description: 'Whether to include each row document rendered as Markdown',
			},
			{
				displayName: 'Updated After (ISO-8601 UTC)',
				name: 'after',
				type: 'string',
				default: '',
				placeholder: '2026-01-01T00:00:00Z',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['listUpdatedRowIds'],
					},
				},
				description:
					'Optional RFC3339/ISO-8601 UTC timestamp filter (defaults to 1 hour ago on AppFlowy Cloud)',
			},
			{
				displayName: 'Pre-Hash Key',
				name: 'preHash',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'crm-deal-1042',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['upsertRow'],
					},
				},
				description:
					'Deterministic key hashed with workspace_id and database_id by AppFlowy Cloud to compute the upserted row UUID',
			},
			{
				displayName: 'Cells (JSON Object)',
				name: 'cells',
				type: 'json',
				default: '{}',
				required: true,
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['createRow', 'upsertRow'],
					},
				},
				description:
					'Map of column name or field ID to cell value (e.g. {"Name":"Ship v1","Status":"In Progress"})',
			},
			{
				displayName: 'Row Document (Markdown)',
				name: 'document',
				type: 'string',
				typeOptions: {
					rows: 4,
				},
				default: '',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['createRow', 'upsertRow'],
					},
				},
				description: 'Optional Markdown document body attached to the database row',
			},

			// ------------------------------------------------------------------
			// Page parameters
			// ------------------------------------------------------------------
			{
				displayName: 'Parent View ID',
				name: 'parentViewId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: {
					show: {
						resource: ['page'],
						operation: ['create'],
					},
				},
				description:
					'UUID of the parent space or folder view (discover via Workspace: Get Folder Views)',
			},
			{
				displayName: 'Page Layout',
				name: 'layout',
				type: 'options',
				options: [
					{ name: 'Document', value: VIEW_LAYOUT.Document },
					{ name: 'Grid', value: VIEW_LAYOUT.Grid },
					{ name: 'Board', value: VIEW_LAYOUT.Board },
					{ name: 'Calendar', value: VIEW_LAYOUT.Calendar },
					{ name: 'Chat', value: VIEW_LAYOUT.Chat },
				],
				default: VIEW_LAYOUT.Document,
				displayOptions: {
					show: {
						resource: ['page'],
						operation: ['create'],
					},
				},
				description: 'AppFlowy ViewLayout enum code (0=Document, 1=Grid, 2=Board, 3=Calendar, 4=Chat)',
			},
			{
				displayName: 'Page Name',
				name: 'name',
				type: 'string',
				default: '',
				displayOptions: {
					show: {
						resource: ['page'],
						operation: ['create'],
					},
				},
				description: 'Title of the new page view',
			},
			{
				displayName: 'Page Data (Optional JSON)',
				name: 'pageData',
				type: 'json',
				default: '',
				displayOptions: {
					show: {
						resource: ['page'],
						operation: ['create'],
					},
				},
				description: 'Optional initial SerdeBlock root document JSON object',
			},
			{
				displayName: 'View ID',
				name: 'viewId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: {
					show: {
						resource: ['page'],
						operation: ['get', 'appendBlocks'],
					},
				},
				description: 'UUID of the target page view',
			},
			{
				displayName: 'Content Mode',
				name: 'contentMode',
				type: 'options',
				options: [
					{
						name: 'Paragraph Text',
						value: 'paragraph',
						description: 'Wrap plain text in an AppFlowy paragraph SerdeBlock automatically',
					},
					{
						name: 'Raw Blocks JSON',
						value: 'blocksJson',
						description: 'Provide an explicit JSON array of AppFlowy SerdeBlock objects',
					},
				],
				default: 'paragraph',
				displayOptions: {
					show: {
						resource: ['page'],
						operation: ['appendBlocks'],
					},
				},
			},
			{
				displayName: 'Paragraph Text',
				name: 'paragraphText',
				type: 'string',
				typeOptions: {
					rows: 4,
				},
				default: '',
				required: true,
				displayOptions: {
					show: {
						resource: ['page'],
						operation: ['appendBlocks'],
						contentMode: ['paragraph'],
					},
				},
				description: 'Plain text appended as a paragraph block to the end of the page',
			},
			{
				displayName: 'Blocks (JSON Array)',
				name: 'blocksJson',
				type: 'json',
				default: '[{"type":"paragraph","data":{"delta":[{"insert":"Hello from n8n"}]}}]',
				required: true,
				displayOptions: {
					show: {
						resource: ['page'],
						operation: ['appendBlocks'],
						contentMode: ['blocksJson'],
					},
				},
				description: 'JSON array of AppFlowy SerdeBlock objects ({ type, data, children? })',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const rawCredentials = (await this.getCredentials('appFlowyApi')) as unknown as AppFlowyCredentials;

		for (let i = 0; i < items.length; i += 1) {
			try {
				const resource = this.getNodeParameter('resource', i) as AppFlowyResource;
				const operation = this.getNodeParameter('operation', i) as
					| WorkspaceOperation
					| DatabaseOperation
					| PageOperation;

				const input = readOperationInput(this, resource, operation, i);
				const spec = buildAppFlowyRequest(rawCredentials, input);

				const requestOptions: IHttpRequestOptions = {
					method: spec.method,
					url: spec.url,
					headers: spec.headers,
					qs: spec.qs,
					body: spec.body as IHttpRequestOptions['body'],
					json: true,
				};

				const response = await this.helpers.httpRequest(requestOptions);
				const unwrapped = unwrapAppFlowyResponse(response);

				if (Array.isArray(unwrapped)) {
					for (const entry of unwrapped) {
						returnData.push({
							json: toDataObject(entry),
							pairedItem: { item: i },
						});
					}
				} else {
					returnData.push({
						json: toDataObject(unwrapped),
						pairedItem: { item: i },
					});
				}
			} catch (error) {
				const formatted = formatAppFlowyError(error, rawCredentials?.accessToken);
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: formatted.message,
							...(formatted.statusCode !== undefined ? { statusCode: formatted.statusCode } : {}),
							...(formatted.appFlowyCode !== undefined
								? { appFlowyCode: formatted.appFlowyCode }
								: {}),
							...(formatted.rateLimit !== undefined
								? { rateLimit: formatted.rateLimit as unknown as IDataObject }
								: {}),
						},
						pairedItem: { item: i },
					});
					continue;
				}

				const description = formatted.rateLimit
					? JSON.stringify({ rateLimit: formatted.rateLimit })
					: undefined;
				throw new NodeOperationError(this.getNode(), formatted.message, {
					itemIndex: i,
					description,
				});
			}
		}

		return [returnData];
	}
}

function toDataObject(value: unknown): IDataObject {
	if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
		return value as IDataObject;
	}
	return { data: value as IDataObject };
}

function readOperationInput(
	ctx: IExecuteFunctions,
	resource: AppFlowyResource,
	operation: WorkspaceOperation | DatabaseOperation | PageOperation,
	itemIndex: number,
): AppFlowyOperationInput {
	if (resource === 'workspace') {
		switch (operation as WorkspaceOperation) {
			case 'list':
				return {
					resource: 'workspace',
					operation: 'list',
					includeMemberCount: ctx.getNodeParameter('includeMemberCount', itemIndex, false) as boolean,
					includeRole: ctx.getNodeParameter('includeRole', itemIndex, false) as boolean,
				};
			case 'getFolder':
				return {
					resource: 'workspace',
					operation: 'getFolder',
					workspaceId: ctx.getNodeParameter('workspaceId', itemIndex) as string,
					depth: ctx.getNodeParameter('depth', itemIndex, 2) as number,
					rootViewId: ctx.getNodeParameter('rootViewId', itemIndex, '') as string,
				};
			case 'inviteMember':
				return {
					resource: 'workspace',
					operation: 'inviteMember',
					workspaceId: ctx.getNodeParameter('workspaceId', itemIndex) as string,
					email: ctx.getNodeParameter('email', itemIndex) as string,
					role: ctx.getNodeParameter('role', itemIndex, 'Member') as AFRole,
					skipEmailSend: ctx.getNodeParameter('skipEmailSend', itemIndex, false) as boolean,
				};
		}
	}

	if (resource === 'database') {
		const workspaceId = ctx.getNodeParameter('workspaceId', itemIndex) as string;
		switch (operation as DatabaseOperation) {
			case 'list':
				return {
					resource: 'database',
					operation: 'list',
					workspaceId,
				};
			case 'getFields':
				return {
					resource: 'database',
					operation: 'getFields',
					workspaceId,
					databaseId: ctx.getNodeParameter('databaseId', itemIndex) as string,
				};
			case 'listRowIds':
				return {
					resource: 'database',
					operation: 'listRowIds',
					workspaceId,
					databaseId: ctx.getNodeParameter('databaseId', itemIndex) as string,
				};
			case 'listRowDetails':
				return {
					resource: 'database',
					operation: 'listRowDetails',
					workspaceId,
					databaseId: ctx.getNodeParameter('databaseId', itemIndex) as string,
					rowIds: ctx.getNodeParameter('rowIds', itemIndex) as string,
					withDoc: ctx.getNodeParameter('withDoc', itemIndex, false) as boolean,
				};
			case 'listUpdatedRowIds':
				return {
					resource: 'database',
					operation: 'listUpdatedRowIds',
					workspaceId,
					databaseId: ctx.getNodeParameter('databaseId', itemIndex) as string,
					after: ctx.getNodeParameter('after', itemIndex, '') as string,
				};
			case 'createRow':
				return {
					resource: 'database',
					operation: 'createRow',
					workspaceId,
					databaseId: ctx.getNodeParameter('databaseId', itemIndex) as string,
					cells: ctx.getNodeParameter('cells', itemIndex, '{}'),
					document: ctx.getNodeParameter('document', itemIndex, '') as string,
				};
			case 'upsertRow':
				return {
					resource: 'database',
					operation: 'upsertRow',
					workspaceId,
					databaseId: ctx.getNodeParameter('databaseId', itemIndex) as string,
					preHash: ctx.getNodeParameter('preHash', itemIndex) as string,
					cells: ctx.getNodeParameter('cells', itemIndex, '{}'),
					document: ctx.getNodeParameter('document', itemIndex, '') as string,
				};
		}
	}

	if (resource === 'page') {
		const workspaceId = ctx.getNodeParameter('workspaceId', itemIndex) as string;
		switch (operation as PageOperation) {
			case 'create':
				return {
					resource: 'page',
					operation: 'create',
					workspaceId,
					parentViewId: ctx.getNodeParameter('parentViewId', itemIndex) as string,
					layout: ctx.getNodeParameter('layout', itemIndex, VIEW_LAYOUT.Document) as ViewLayoutCode,
					name: ctx.getNodeParameter('name', itemIndex, '') as string,
					pageData: ctx.getNodeParameter('pageData', itemIndex, ''),
				};
			case 'get':
				return {
					resource: 'page',
					operation: 'get',
					workspaceId,
					viewId: ctx.getNodeParameter('viewId', itemIndex) as string,
				};
			case 'appendBlocks': {
				const contentMode = ctx.getNodeParameter('contentMode', itemIndex, 'paragraph') as
					| 'paragraph'
					| 'blocksJson';
				return {
					resource: 'page',
					operation: 'appendBlocks',
					workspaceId,
					viewId: ctx.getNodeParameter('viewId', itemIndex) as string,
					contentMode,
					paragraphText:
						contentMode === 'paragraph'
							? (ctx.getNodeParameter('paragraphText', itemIndex, '') as string)
							: undefined,
					blocksJson:
						contentMode === 'blocksJson'
							? ctx.getNodeParameter('blocksJson', itemIndex, '[]')
							: undefined,
				};
			}
		}
	}

	throw new Error(`Unsupported resource/operation: ${String(resource)}/${String(operation)}`);
}
