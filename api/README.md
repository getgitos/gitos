# Gitos API

Rails 8 API-only backend for **Gitos**, a GitKraken-style git GUI (desktop + mobile clients).
It stores users, organizations, roles/permissions, projects, boards (columns), cards, sprints,
links between cards and git branches/PRs/commits/deployments, comments, activity/audit log and
notifications.

Git operations and GitHub/Bitbucket API calls happen **in the client**. The backend never stores
provider tokens; the client reports what happened through `POST /projects/:id/events`.

The full endpoint reference with request/response shapes is in [API.md](API.md).

## Stack

- Ruby 4.0.5, Rails 8.1 (API only), PostgreSQL 14+
- Blueprinter + Oj for serialization (`app/blueprints`)
- bcrypt (`has_secure_password`), opaque Bearer tokens (only a SHA256 digest is stored)
- rack-cors (any origin on `/api/*`, `Authorization` and pagination headers exposed)
- RSpec request specs

## Code layout

| Path | What |
|---|---|
| `app/controllers/api/v1/*` | Thin controllers: permit params, call one service, render with a blueprint |
| `app/services/<resource>/<action>.rb` | All logic. `CardsController#create` → `Cards::Create.call(...)`, returns a `Result` |
| `app/services/application_service.rb`, `result.rb` | `.call` wraps `#call`; domain errors become `Result.failure` |
| `app/services/access.rb` | Membership-scoped lookups (404 for non-members) + `authorize!` (403) |
| `app/policies/permissions.rb` | The single role → permission map |
| `app/errors/errors.rb` | `Errors::Unauthorized/Forbidden/NotFound/Validation/...` with status + code |
| `app/blueprints/*` | JSON shapes |
| `app/services/activity_log.rb`, `notifier.rb`, `mentions.rb` | Activity log, notifications, @mention parsing |

## Setup

```bash
cd gitos/api
bundle install

# Postgres: any running server works. Locally we use brew's postgresql@14 on 5432:
brew services start postgresql@14
pg_isready -h localhost -p 5432

bin/rails db:prepare     # creates gitos_development + gitos_test, migrates
bin/rails db:seed        # demo data (see below)
```

### Environment variables

| Var | Default | Notes |
|---|---|---|
| `DB_HOST` | `localhost` | |
| `DB_PORT` | `5432` | brew postgresql@14 |
| `DB_USER` | `$USER` | |
| `DB_PASSWORD` | (none) | |
| `DB_NAME` | `gitos_development` | `gitos_production` in production |
| `DB_TEST_NAME` | `gitos_test` | |
| `DATABASE_URL` | | Overrides the above (production) |
| `PORT` | `3090` | Puma port |
| `RAILS_MAX_THREADS` | `5` | |

## Run

```bash
bin/rails server -p 3090
curl localhost:3090/api/v1/health
```

## Tests

```bash
bundle exec rspec
```

Request specs cover auth, permissions (viewer cannot create cards, developer cannot manage members,
non-members get 404), card CRUD + move + key generation, board, link de-duplication, git events →
rules moving cards, and comment @mentions → notifications.

## Test credentials (seeds)

| Email | Password | Role in org "Rankmi" |
|---|---|---|
| `demo@gitos.dev` | `gitos-demo-123` | owner |
| `teammate@gitos.dev` | `gitos-demo-123` | developer (github_login `tina`) |
| `viewer@gitos.dev` | `gitos-demo-123` | viewer |

Seeds also create project `RKM` (default columns, a GitHub repository, 7 cards incl. a subtask,
an active sprint, 5 automation rules, a PR event on RKM-2, a comment mentioning `@tina`) and a
pending invitation for `newcomer@gitos.dev`.

## Concepts

- **Roles**: `owner`, `admin`, `maintainer`, `developer`, `viewer`. Reading anything in an organization
  only requires membership. Write permissions:

  | Permission | viewer | developer | maintainer | admin | owner |
  |---|---|---|---|---|---|
  | `card.create`, `card.update`, `card.move`, `comment.create`, `event.create` | | ✓ | ✓ | ✓ | ✓ |
  | `card.delete`, `project.create`, `project.manage`, `sprint.manage`, `rule.manage` | | | ✓ | ✓ | ✓ |
  | `org.manage`, `members.manage`, `audit.read` | | | | ✓ | ✓ |
  | `org.delete` | | | | | ✓ |

  Only owners can grant/revoke `owner`; admins cannot change members with a role ≥ theirs; an
  organization always keeps at least one owner. Any member can leave (delete their own membership).
- **Card keys**: `<PROJECT KEY>-<n>` with a per-project sequence (`RKM-1`, `RKM-2`, ...). Renaming the
  project key rewrites the keys.
- **Git events**: the client posts `branch_created | commit_pushed | pr_opened | pr_approved | pr_merged | deployed`.
  The API finds card keys (case-insensitive) in the branch name and PR title, upserts links, applies the
  enabled rule for that trigger (moves the card) and logs activity.
- **Mentions**: `@handle` in a comment, where a member's handles are their `github_login`,
  `bitbucket_login` and the local part of their email. Code spans are ignored.
- **Errors**: always `{"error": {"code", "message", "details"}}` with 400/401/403/404/422/429.
- **Pagination**: `?page=&per_page=` (default 50, max 200) on index endpoints; headers `X-Total-Count`,
  `X-Page`, `X-Per-Page`.

## Endpoints (all under `/api/v1`)

```
GET    /health
POST   /auth/signup            POST /auth/login           DELETE /auth/logout
GET    /me                     PATCH /me

GET|POST              /organizations
GET|PATCH|DELETE      /organizations/:id
GET                   /organizations/:id/permissions
GET|POST              /organizations/:organization_id/memberships
PATCH|DELETE          /organizations/:organization_id/memberships/:id
GET                   /organizations/:organization_id/invitations
DELETE                /invitations/:id
POST                  /invitations/:token/accept
GET                   /organizations/:organization_id/audit_logs

GET|POST              /organizations/:organization_id/projects
GET|PATCH|DELETE      /projects/:id
GET                   /projects/:id/board
GET                   /projects/:id/timeline?from=&to=
GET                   /projects/:project_id/activities

GET|POST              /projects/:project_id/repositories
GET|PATCH|DELETE      /repositories/:id

GET|POST              /projects/:project_id/columns
PATCH                 /projects/:project_id/columns/reorder
GET|PATCH|DELETE      /columns/:id

GET|POST              /projects/:project_id/cards
GET|PATCH|DELETE      /cards/:id
PATCH                 /cards/:id/move
GET                   /cards/by_key/:key
GET                   /cards/:card_id/activities

GET|POST              /cards/:card_id/links
PATCH|DELETE          /links/:id                (alias: /cards/:card_id/links/:id)
GET|POST              /cards/:card_id/comments
PATCH|DELETE          /comments/:id             (alias: /cards/:card_id/comments/:id)

GET|POST              /projects/:project_id/sprints
GET|PATCH|DELETE      /sprints/:id
GET|POST              /projects/:project_id/rules
GET|PATCH|DELETE      /rules/:id
POST                  /projects/:project_id/events

GET                   /notifications?unread=true
PATCH                 /notifications/:id/read
POST                  /notifications/read_all
```
