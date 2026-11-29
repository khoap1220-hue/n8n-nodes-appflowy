# n8n-nodes-appflowy

MIT-licensed [n8n](https://n8n.io/) community node for **AppFlowy Cloud** (`https://beta.appflowy.cloud`) and **self-hosted AppFlowy Cloud** servers.

Every route, header, query parameter, and request body in this package is aligned directly against the [`AppFlowy-IO/AppFlowy-Cloud`](https://github.com/AppFlowy-IO/AppFlowy-Cloud) Rust server (`src/api/user.rs`, `src/api/workspace.rs`, `src/biz/authentication/jwt.rs`, `libs/shared-entity/src/dto/workspace_dto.rs`, and `libs/workspace-template/src/document/parser.rs`).

## Features

- **Zero runtime external dependencies** (`n8n-workflow` peer dependency only).
- **Works with both AppFlowy Cloud and self-hosted instances** via configurable Base URL.
- **Verified Bearer JWT authentication** (`Authorization: Bearer <token>`) with credential test against `GET /api/user/profile`.
- **Hardened request & error handling**:
  - Strict URL validation and per-segment `encodeURIComponent` encoding (blocks path traversal).
  - Automatic token/JWT redaction on all surfaced errors.
  - Structured HTTP `429` retry metadata extraction (`Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`).
  - Automatic `AppResponse<T>` envelope (`{ code, message, data }`) unwrapping and non-zero `ErrorCode` detection.

## Supported Resources & Verified Endpoints

### Workspace

| Operation | HTTP Endpoint | AppFlowy-Cloud Handler |
| --- | --- | --- |
| **List Workspaces** | `GET /api/workspace` | `list_workspace_handler` (`src/api/workspace.rs`) |
| **Get Folder Views** | `GET /api/workspace/{workspace_id}/folder` | `get_workspace_folder_handler` (`src/api/workspace.rs`) |
| **Invite Member** | `POST /api/workspace/{workspace_id}/invite` | `post_workspace_invite_handler` (`src/api/workspace.rs`) |

### Database

| Operation | HTTP Endpoint | AppFlowy-Cloud Handler |
| --- | --- | --- |
| **List Databases** | `GET /api/workspace/{workspace_id}/database` | `list_database_handler` (`src/api/workspace.rs`) |
| **Get Fields** | `GET /api/workspace/{workspace_id}/database/{database_id}/fields` | `get_database_fields_handler` (`src/api/workspace.rs`) |
| **List Row IDs** | `GET /api/workspace/{workspace_id}/database/{database_id}/row` | `list_database_row_id_handler` (`src/api/workspace.rs`) |
| **Get Row Details** | `GET /api/workspace/{workspace_id}/database/{database_id}/row/detail` | `list_database_row_details_handler` (`src/api/workspace.rs`) |
| **List Updated Row IDs** | `GET /api/workspace/{workspace_id}/database/{database_id}/row/updated` | `list_database_row_id_updated_handler` (`src/api/workspace.rs`) |
| **Create Row** | `POST /api/workspace/{workspace_id}/database/{database_id}/row` | `post_database_row_handler` (`src/api/workspace.rs`) |
| **Upsert Row** | `PUT /api/workspace/{workspace_id}/database/{database_id}/row` | `put_database_row_handler` (`src/api/workspace.rs`) |

### Page

| Operation | HTTP Endpoint | AppFlowy-Cloud Handler |
| --- | --- | --- |
| **Create Page** | `POST /api/workspace/{workspace_id}/page-view` | `post_page_view_handler` (`src/api/workspace.rs`) |
| **Get Page** | `GET /api/workspace/{workspace_id}/page-view/{view_id}` | `get_page_view_handler` (`src/api/workspace.rs`) |
| **Append Blocks** | `POST /api/workspace/{workspace_id}/page-view/{view_id}/append-block` | `append_block_to_page_handler` (`src/api/workspace.rs`) |

## Quickstart

### Install from source (self-hosted n8n)

```bash
git clone https://github.com/khoap1220-hue/n8n-nodes-appflowy.git
cd n8n-nodes-appflowy
npm install
npm run build
```

Then install or link the built package into your n8n custom extensions directory (`~/.n8n/custom`) and restart n8n.

### Credentials

Create an **AppFlowy Cloud API** credential in n8n:

1. **Base URL**: `https://beta.appflowy.cloud` (or your self-hosted AppFlowy Cloud URL).
2. **Access Token**: GoTrue Bearer JWT access token (sent as `Authorization: Bearer <token>`).
3. Click **Test** — n8n verifies the credential against `GET /api/user/profile`.

### Example: Upsert a Database Row

Select **Resource: Database** -> **Operation: Upsert Row**:

- **Workspace ID**: `<workspace-uuid>`
- **Database ID**: `<database-uuid>`
- **Pre-Hash Key**: `crm-deal-1042` (AppFlowy Cloud hashes `(workspace_id, database_id, pre_hash)` with SHA-256 to create or update the row idempotently)
- **Cells**: `{"Name": "Acme Expansion", "Status": "In Progress"}`
- **Row Document**: Optional Markdown body attached to the row.

## Development & Verification

```bash
npm run typecheck
npm run build
npm test
```

## License

[MIT](./LICENSE)

---

## Enterprise Support & Custom Integrations

Need help extending this node for production workflows, n8n Cloud verification, or self-hosted deployments?
- Custom triggers, OAuth token refresh flows, and bulk database sync pipelines.
- Official n8n Cloud community node verification and CI hardening.
- Model Context Protocol (`appflowy-mcp`) servers and workflow automation audits.
- Async delivery with full test suites, reproducible builds, and clean MIT handover.
- Details and scope options: https://khoaphan.dev/services/?ref=appflowy-n8n
