# Gitos API reference (v1)

Base URL: `http://localhost:3090/api/v1`. JSON in and out (`Content-Type: application/json`).
Send body fields at the top level (no `{card: {...}}` wrapper). Timestamps are ISO 8601 UTC with
milliseconds (`"2026-12-02T18:53:28.256Z"`); dates are `"YYYY-MM-DD"`. Ids are integers.

## Conventions

**Auth**: every endpoint except `GET /health`, `POST /auth/signup` and `POST /auth/login` needs
`Authorization: Bearer <token>`. Tokens last 90 days.

**Errors** (all statuses):

```json
{ "error": { "code": "validation_failed", "message": "Title can't be blank", "details": { "title": ["can't be blank"] } } }
```

| Status | `code` values |
|---|---|
| 400 | `bad_request` (malformed JSON) |
| 401 | `unauthorized`, `invalid_credentials` |
| 403 | `forbidden` (`details: {permission, role}`), `email_mismatch` |
| 404 | `not_found` — also returned when you are not a member of the organization |
| 422 | `validation_failed`, `duplicate`, `parameter_missing`, `last_owner`, `already_member` |
| 429 | `rate_limited` (login: 10 / 3 min per IP; signup: 20 / hour per IP) |

**Pagination** (every `index` that returns a JSON array): `?page=1&per_page=50` (max 200).
Response headers: `X-Total-Count`, `X-Page`, `X-Per-Page`.

**Deletes** return `204 No Content` with an empty body.

## Shared objects

```jsonc
// User
{ "id": 1, "name": "Demo User", "email": "demo@gitos.dev", "avatar_url": null,
  "github_login": "demo", "bitbucket_login": null }
// "Me" user (auth + /me) adds: "created_at", "updated_at"

// Organization  (role = the current user's role)
{ "id": 1, "name": "Rankmi", "slug": "rankmi", "role": "owner", "created_at": "...", "updated_at": "..." }

// Membership
{ "id": 3, "organization_id": 1, "user_id": 2, "role": "developer", "created_at": "...", "updated_at": "...", "user": User }

// Invitation
{ "id": 1, "organization_id": 1, "email": "newcomer@gitos.dev", "role": "developer", "token": "x9Qb...",
  "expires_at": "...", "accepted_at": null, "created_at": "...", "invited_by": User }

// Project
{ "id": 1, "organization_id": 1, "name": "Rankmi Platform", "key": "RKM", "description": "...",
  "color": "#6E56CF", "created_at": "...", "updated_at": "..." }
// Project (detail: show/create/update) adds: "columns": [Column], "repositories": [Repository]

// Repository
{ "id": 1, "project_id": 1, "provider": "github", "full_name": "rankmi/platform",
  "clone_url": "git@github.com:rankmi/platform.git", "default_branch": "main",
  "html_url": "https://github.com/rankmi/platform", "created_at": "...", "updated_at": "..." }

// Column   git_state: todo|in_progress|in_review|ready|merged|deployed|none
{ "id": 1, "project_id": 1, "name": "Por hacer", "position": 0, "git_state": "todo", "wip_limit": null,
  "created_at": "...", "updated_at": "..." }

// Card (list form: index, board, subtasks)
{ "id": 2, "key": "RKM-2", "number": 2, "project_id": 1, "title": "Login rate limiting",
  "kind": "chore",            // feature|bug|chore|spike|epic
  "priority": "medium",       // low|medium|high|urgent
  "column_id": 3, "position": 1.0, "assignee_id": 2, "reporter_id": 1,
  "labels": ["backend", "security"], "estimate": 2, "start_on": "2026-12-01", "due_on": "2026-12-08",
  "sprint_id": 1, "parent_id": null, "created_at": "...", "updated_at": "...",
  "assignee": User | null,
  "links_count": 2,
  "links_summary": { "branches": 1, "pull_requests": 1, "open_pull_requests": 1, "merged_pull_requests": 0, "deployments": 0 } }

// Card (detail: show, by_key, create, update, move) = list form +
{ "links": [CardLink], "description": "markdown", "reporter": User | null,
  "parent": CardRef | null, "subtasks": [Card], "comments_count": 1 }

// CardRef (minimal card)
{ "id": 1, "key": "RKM-1", "number": 1, "project_id": 1, "title": "...", "kind": "epic", "priority": "medium", "column_id": 1 }

// CardLink   kind: branch|pull_request|commit|issue|deployment ; provider: github|bitbucket|gitlab|local|null
{ "id": 2, "card_id": 2, "kind": "pull_request", "provider": "github", "repository": "rankmi/platform",
  "ref": null, "number": 42, "url": "https://github.com/rankmi/platform/pull/42",
  "state": "open", "title": "RKM-2: rate limit login", "created_at": "...", "updated_at": "..." }

// Comment
{ "id": 1, "card_id": 2, "body": "@tina looks good", "edited_at": null, "created_at": "...", "updated_at": "...", "author": User | null }

// Sprint   state: planned|active|closed
{ "id": 1, "project_id": 1, "name": "Sprint 1", "goal": "Ship the board MVP", "starts_on": "2026-11-29",
  "ends_on": "2026-12-13", "state": "active", "created_at": "...", "updated_at": "..." }

// Rule   trigger: branch_created|commit_pushed|pr_opened|pr_approved|pr_merged|deployed
{ "id": 1, "project_id": 1, "name": "pr_opened → En revisión", "trigger": "pr_opened", "column_id": 3,
  "enabled": true, "created_at": "...", "updated_at": "..." }

// Activity
{ "id": 32, "action": "card.moved", "organization_id": 1, "project_id": 1, "card_id": 3,
  "subject_type": "Card", "subject_id": 3,
  "data": { "key": "RKM-3", "from_column_id": 1, "to_column_id": 5, "to_column": "En main", "git_state": "merged", "via": "rule", "rule_id": 4, "event": "pr_merged" },
  "created_at": "...", "actor": User | null }

// Notification   kind: assigned|mentioned
{ "id": 1, "kind": "mentioned", "organization_id": 1, "card_id": 2, "comment_id": 1,
  "data": { "key": "RKM-2", "title": "...", "excerpt": "..." }, "read_at": null, "read": false,
  "created_at": "...", "actor": User | null, "card": CardRef | null }
```

Activity `action` values: `organization.created|updated`, `member.added|invited|joined|removed|role_changed|invitation_revoked`,
`project.created|updated|deleted`, `repository.added|removed`, `column.created|deleted`, `columns.reordered`,
`card.created|updated|assigned|moved|deleted|linked|unlinked|link_updated`, `comment.created|updated|deleted`,
`sprint.created|started|planned|closed|deleted`, `rule.created`, `git.<event type>`.

---

## Health

`GET /health` (no auth) → `200 {"status": "ok", "database": "ok", "time": "..."}`

## Auth

`POST /auth/signup` `{ "name": "Ana", "email": "ana@example.com", "password": "min 8 chars" }` → `201`
`POST /auth/login` `{ "email": "...", "password": "..." }` → `200`

```json
{ "token": "pV3...opaque", "user": { "id": 1, "name": "Ana", "email": "ana@example.com", "avatar_url": null,
  "github_login": null, "bitbucket_login": null, "created_at": "...", "updated_at": "..." } }
```

`DELETE /auth/logout` → `204` (revokes the token used).

## Me

`GET /me` → Me user.
`PATCH /me` `{ "name"?, "avatar_url"?, "github_login"?, "bitbucket_login"? }` → Me user.

## Organizations

| Method | Path | Body | Response | Permission |
|---|---|---|---|---|
| GET | `/organizations` | | `[Organization]` | — |
| POST | `/organizations` | `{name, slug?}` | `201 Organization` (creator = owner) | — |
| GET | `/organizations/:id` | | `Organization` | member |
| PATCH | `/organizations/:id` | `{name?, slug?}` | `Organization` | `org.manage` |
| DELETE | `/organizations/:id` | | `204` | `org.delete` |
| GET | `/organizations/:id/permissions` | | see below | member |

```json
{ "organization_id": 1, "role": "developer",
  "permissions": ["card.create", "card.update", "card.move", "comment.create", "event.create"] }
```

Full permission list: `card.create card.update card.move comment.create event.create card.delete project.create
project.manage sprint.manage rule.manage org.manage members.manage audit.read org.delete`.

## Memberships & invitations

| Method | Path | Body | Response | Permission |
|---|---|---|---|---|
| GET | `/organizations/:organization_id/memberships` | | `[Membership]` | member |
| POST | `/organizations/:organization_id/memberships` | `{email, role?}` (role default `developer`) | `201` see below | `members.manage` |
| PATCH | `/organizations/:organization_id/memberships/:id` | `{role}` | `Membership` | `members.manage` |
| DELETE | `/organizations/:organization_id/memberships/:id` | | `204` | `members.manage` (or yourself, to leave) |
| GET | `/organizations/:organization_id/invitations` | | `[Invitation]` (pending only) | `members.manage` |
| DELETE | `/invitations/:id` | | `204` | `members.manage` |
| POST | `/invitations/:token/accept` | | `Membership` | logged-in user whose email matches the invitation |

POST memberships returns one of:

```json
{ "type": "membership", "membership": Membership }
{ "type": "invitation", "invitation": Invitation }
```

(`invitation` when no user has that email yet; share `token` with the person, who then signs up and calls accept.
Invitations expire after 14 days. Re-inviting the same email refreshes the token.)

## Projects

| Method | Path | Body | Response | Permission |
|---|---|---|---|---|
| GET | `/organizations/:organization_id/projects` | | `[Project]` | member |
| POST | `/organizations/:organization_id/projects` | `{name, key, description?, color?}` | `201 Project(detail)` | `project.create` |
| GET | `/projects/:id` | | `Project(detail)` | member |
| PATCH | `/projects/:id` | `{name?, key?, description?, color?}` | `Project(detail)` | `project.manage` |
| DELETE | `/projects/:id` | | `204` | `project.manage` |

`key`: 2–10 chars, letters/digits, starts with a letter; uppercased; unique per organization.
`color`: `#RGB` or `#RRGGBB`. Creating a project seeds 6 columns: Por hacer (`todo`), En desarrollo
(`in_progress`), En revisión (`in_review`), Listo para main (`ready`), En main (`merged`), Desplegado (`deployed`).

### Board

`GET /projects/:id/board?sprint_id=&assignee_id=&label=` (`sprint_id=none` → cards without sprint)

```json
{ "project": Project,
  "columns": [ { "id": 1, "project_id": 1, "name": "Por hacer", "position": 0, "git_state": "todo", "wip_limit": null,
                 "created_at": "...", "updated_at": "...", "cards_count": 3, "cards": [Card, ...] } ] }
```

Columns are ordered by `position`; cards by `position` then `id`.

### Timeline

`GET /projects/:id/timeline?from=2026-12-01&to=2026-12-31` (defaults: today−30 .. today+90).
Cards having `start_on` or `due_on` overlapping the range (each with `links`), and overlapping sprints.

```json
{ "project": Project, "from": "2026-12-01", "to": "2026-12-31",
  "cards": [ Card + { "links": [CardLink] } ], "sprints": [Sprint] }
```

## Repositories

| Method | Path | Body | Permission |
|---|---|---|---|
| GET | `/projects/:project_id/repositories` | | member |
| POST | `/projects/:project_id/repositories` | `{provider, full_name, clone_url?, default_branch? (main), html_url?}` | `project.manage` |
| GET | `/repositories/:id` | | member |
| PATCH | `/repositories/:id` | same fields | `project.manage` |
| DELETE | `/repositories/:id` | | `project.manage` |

`provider`: `github|bitbucket|gitlab|local`; unique on project + provider + full_name.

## Columns

| Method | Path | Body | Permission |
|---|---|---|---|
| GET | `/projects/:project_id/columns` | | member |
| POST | `/projects/:project_id/columns` | `{name, git_state? (none), wip_limit?, position?}` (no position → last; with position → inserted, others shift) | `project.manage` |
| PATCH | `/projects/:project_id/columns/reorder` | `{column_ids: [5, 1, 2, ...]}` (all ids of the project) → `[Column]` | `project.manage` |
| GET | `/columns/:id` | | member |
| PATCH | `/columns/:id` | `{name?, git_state?, wip_limit?}` | `project.manage` |
| DELETE | `/columns/:id?move_to_column_id=2` | `move_to_column_id` required if the column has cards (they move to the end of that column) | `project.manage` |

`wip_limit` is informational (not enforced).

## Cards

| Method | Path | Body | Response | Permission |
|---|---|---|---|---|
| GET | `/projects/:project_id/cards` | filters below | `[Card]` (newest number first) | member |
| POST | `/projects/:project_id/cards` | card fields | `201 Card(detail)` | `card.create` |
| GET | `/cards/:id` | | `Card(detail)` | member |
| GET | `/cards/by_key/:key` | e.g. `RKM-12` (case-insensitive), searched across all your orgs | `Card(detail)` | member |
| PATCH | `/cards/:id` | card fields | `Card(detail)` | `card.update` |
| PATCH | `/cards/:id/move` | `{column_id, position?}` | `Card(detail)` | `card.move` |
| DELETE | `/cards/:id` | | `204` (subtasks are kept, `parent_id` → null) | `card.delete` |

Card fields (all optional except `title` on create):
`title, description, kind, priority, column_id, position, assignee_id, labels (string[]), estimate (int ≥ 0),
start_on, due_on, sprint_id, parent_id`.

- `key`/`number` are assigned automatically (`RKM-1`, `RKM-2`, ...); `reporter_id` = creator.
- `column_id` defaults to the first column; `position` (float) defaults to the end of the column.
  To drop a card between two others send the midpoint, e.g. `(a.position + b.position) / 2`.
- `assignee_id` must be an org member; `column_id`, `sprint_id`, `parent_id` must belong to the same project.
- Changing `column_id` in `PATCH /cards/:id` behaves like a move (end of column). `PATCH /cards/:id` ignores `position`.
- Assigning a card notifies the assignee (`kind: "assigned"`).

Index filters: `q` (title/description/key, ILIKE), `column_id`, `assignee_id` (`none` = unassigned),
`sprint_id` (`none` = backlog), `kind`, `priority`, `label`, `parent_id` (`none` = top-level only), `mine=true`.

## Card links

| Method | Path | Body | Permission |
|---|---|---|---|
| GET | `/cards/:card_id/links` | | member |
| POST | `/cards/:card_id/links` | `{kind, provider?, repository?, ref?, number?, url?, state?, title?}` → `201 CardLink` | `card.update` |
| PATCH | `/links/:id` (or `/cards/:card_id/links/:id`) | same fields → `CardLink` | `card.update` |
| DELETE | `/links/:id` (or `/cards/:card_id/links/:id`) | `204` | `card.update` |

- `branch`, `commit` (sha), `deployment` (environment) require `ref`; `pull_request` requires `number`.
- `state` is free text: `open|draft|approved|merged|closed|active|deployed|...`.
- Unique per card on `kind + repository + (number for pull_request/issue, otherwise ref)`; a duplicate → `422 duplicate`.

## Comments

| Method | Path | Body | Permission |
|---|---|---|---|
| GET | `/cards/:card_id/comments` | | member (oldest first) |
| POST | `/cards/:card_id/comments` | `{body}` → `201 Comment` | `comment.create` |
| PATCH | `/comments/:id` (or `/cards/:card_id/comments/:id`) | `{body}` → `Comment` (sets `edited_at`) | author only |
| DELETE | `/comments/:id` (or `/cards/:card_id/comments/:id`) | `204` | author, or `card.delete` |

`@handle` mentions notify org members (`kind: "mentioned"`), where handle = `github_login`, `bitbucket_login`
or the email local part (case-insensitive). Mentions in `` `code` `` are ignored; editing does not re-notify.

## Sprints

| Method | Path | Body | Permission |
|---|---|---|---|
| GET | `/projects/:project_id/sprints?state=active` | | member |
| POST | `/projects/:project_id/sprints` | `{name, goal?, starts_on?, ends_on?, state? (planned)}` → `201 Sprint` | `sprint.manage` |
| GET | `/sprints/:id` | | member |
| PATCH | `/sprints/:id` | same fields | `sprint.manage` |
| DELETE | `/sprints/:id` | `204` (cards keep existing, `sprint_id` → null) | `sprint.manage` |

## Rules (board automation)

| Method | Path | Body | Permission |
|---|---|---|---|
| GET | `/projects/:project_id/rules` | | member |
| POST | `/projects/:project_id/rules` | `{trigger, column_id, name?, enabled? (true)}` → `201 Rule` | `rule.manage` |
| GET | `/rules/:id` | | member |
| PATCH | `/rules/:id` | same fields | `rule.manage` |
| DELETE | `/rules/:id` | `204` | `rule.manage` |

If several enabled rules share a trigger, the most recently created one wins.

## Git events

`POST /projects/:project_id/events` — permission `event.create` (developer and up).

```json
{ "type": "pr_opened",
  "provider": "github", "repository": "rankmi/platform",
  "branch": "feature/rkm-12-login", "sha": "abc123...",
  "pr_number": 42, "pr_url": "https://github.com/rankmi/platform/pull/42", "pr_title": "RKM-12: login",
  "pr_state": "open", "environment": "production", "url": "https://deploy.example/123" }
```

Only `type` is required (`branch_created|commit_pushed|pr_opened|pr_approved|pr_merged|deployed`).
Card keys of **this** project (`RKM-12`, case-insensitive) are searched in `branch` and `pr_title`. For each matched card:

- `branch` → link `kind: "branch"`, `ref: branch`, `state: "active"` (`"merged"` on `pr_merged`)
- `pr_number` → link `kind: "pull_request"`, `state: pr_state || open/approved/merged` (by type), `url`, `title`
- `commit_pushed` + `sha` → link `kind: "commit"`, `ref: sha`
- `deployed` → link `kind: "deployment"`, `ref: environment` (default `production`), `state: "deployed"`
- links are upserted (no duplicates), the enabled rule for `type` moves the card, activity `git.<type>` is logged.

Response `200`:

```json
{ "type": "pr_opened", "matched_keys": ["RKM-12"], "rule_id": 2,
  "results": [ { "card_id": 12, "key": "RKM-12", "moved": true, "from_column_id": 2, "to_column_id": 3, "link_ids": [7, 8] } ],
  "cards": [ Card + { "links": [CardLink] } ] }
```

## Activities & audit log

- `GET /projects/:project_id/activities?action_name=card.moved` → `[Activity]` newest first (member).
- `GET /cards/:card_id/activities?action_name=` → `[Activity]` (member).
- `GET /organizations/:organization_id/audit_logs?action_name=&actor_id=&project_id=&since=&until=` → `[Activity]`
  for the whole organization (`audit.read`, admin/owner). `since`/`until` are ISO 8601 timestamps.

(The filter is `action_name` because `action` is reserved by Rails.)

## Notifications

- `GET /notifications?unread=true` → `[Notification]` newest first; header `X-Unread-Count`.
- `PATCH /notifications/:id/read` → `Notification`.
- `POST /notifications/read_all` → `{ "updated": 3 }`.
