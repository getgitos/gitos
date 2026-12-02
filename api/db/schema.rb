# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_03_000001) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"

  create_table "activities", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "project_id"
    t.bigint "card_id"
    t.bigint "actor_id"
    t.string "action", null: false
    t.string "subject_type"
    t.bigint "subject_id"
    t.jsonb "data", default: {}, null: false
    t.datetime "created_at", null: false
    t.index ["actor_id"], name: "index_activities_on_actor_id"
    t.index ["card_id"], name: "index_activities_on_card_id"
    t.index ["organization_id", "created_at"], name: "index_activities_on_organization_id_and_created_at"
    t.index ["organization_id"], name: "index_activities_on_organization_id"
    t.index ["project_id"], name: "index_activities_on_project_id"
    t.index ["subject_type", "subject_id"], name: "index_activities_on_subject_type_and_subject_id"
  end

  create_table "api_tokens", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "token_digest", null: false
    t.string "user_agent"
    t.datetime "last_used_at"
    t.datetime "expires_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["token_digest"], name: "index_api_tokens_on_token_digest", unique: true
    t.index ["user_id"], name: "index_api_tokens_on_user_id"
  end

  create_table "card_links", force: :cascade do |t|
    t.bigint "card_id", null: false
    t.string "kind", null: false
    t.string "provider"
    t.string "repository"
    t.string "ref"
    t.integer "number"
    t.string "url"
    t.string "state"
    t.string "title"
    t.string "identity", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["card_id", "identity"], name: "index_card_links_on_card_id_and_identity", unique: true
    t.index ["card_id"], name: "index_card_links_on_card_id"
  end

  create_table "cards", force: :cascade do |t|
    t.bigint "project_id", null: false
    t.bigint "column_id", null: false
    t.bigint "sprint_id"
    t.bigint "parent_id"
    t.bigint "assignee_id"
    t.bigint "reporter_id"
    t.integer "number", null: false
    t.string "key", null: false
    t.string "title", null: false
    t.text "description"
    t.string "kind", default: "feature", null: false
    t.string "priority", default: "medium", null: false
    t.float "position", default: 0.0, null: false
    t.string "labels", default: [], null: false, array: true
    t.integer "estimate"
    t.date "start_on"
    t.date "due_on"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["assignee_id"], name: "index_cards_on_assignee_id"
    t.index ["column_id", "position"], name: "index_cards_on_column_id_and_position"
    t.index ["column_id"], name: "index_cards_on_column_id"
    t.index ["key"], name: "index_cards_on_key"
    t.index ["labels"], name: "index_cards_on_labels", using: :gin
    t.index ["parent_id"], name: "index_cards_on_parent_id"
    t.index ["project_id", "number"], name: "index_cards_on_project_id_and_number", unique: true
    t.index ["project_id"], name: "index_cards_on_project_id"
    t.index ["reporter_id"], name: "index_cards_on_reporter_id"
    t.index ["sprint_id"], name: "index_cards_on_sprint_id"
  end

  create_table "columns", force: :cascade do |t|
    t.bigint "project_id", null: false
    t.string "name", null: false
    t.integer "position", default: 0, null: false
    t.string "git_state", default: "none", null: false
    t.integer "wip_limit"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["project_id", "position"], name: "index_columns_on_project_id_and_position"
    t.index ["project_id"], name: "index_columns_on_project_id"
  end

  create_table "comments", force: :cascade do |t|
    t.bigint "card_id", null: false
    t.bigint "author_id"
    t.text "body", null: false
    t.datetime "edited_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_comments_on_author_id"
    t.index ["card_id"], name: "index_comments_on_card_id"
  end

  create_table "invitations", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "invited_by_id"
    t.string "email", null: false
    t.string "role", default: "developer", null: false
    t.string "token", null: false
    t.datetime "accepted_at"
    t.datetime "expires_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "organization_id, lower((email)::text)", name: "index_invitations_on_org_and_email"
    t.index ["invited_by_id"], name: "index_invitations_on_invited_by_id"
    t.index ["organization_id"], name: "index_invitations_on_organization_id"
    t.index ["token"], name: "index_invitations_on_token", unique: true
  end

  create_table "memberships", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "user_id", null: false
    t.string "role", default: "developer", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id", "user_id"], name: "index_memberships_on_organization_id_and_user_id", unique: true
    t.index ["organization_id"], name: "index_memberships_on_organization_id"
    t.index ["user_id"], name: "index_memberships_on_user_id"
  end

  create_table "notifications", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "actor_id"
    t.bigint "organization_id"
    t.bigint "card_id"
    t.bigint "comment_id"
    t.string "kind", null: false
    t.jsonb "data", default: {}, null: false
    t.datetime "read_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["actor_id"], name: "index_notifications_on_actor_id"
    t.index ["card_id"], name: "index_notifications_on_card_id"
    t.index ["comment_id"], name: "index_notifications_on_comment_id"
    t.index ["organization_id"], name: "index_notifications_on_organization_id"
    t.index ["user_id", "read_at"], name: "index_notifications_on_user_id_and_read_at"
    t.index ["user_id"], name: "index_notifications_on_user_id"
  end

  create_table "oauth_handoffs", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "provider", null: false
    t.string "state", null: false
    t.string "status", default: "pending", null: false
    t.text "payload"
    t.string "error"
    t.datetime "expires_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["expires_at"], name: "index_oauth_handoffs_on_expires_at"
    t.index ["state"], name: "index_oauth_handoffs_on_state", unique: true
    t.index ["user_id"], name: "index_oauth_handoffs_on_user_id"
  end

  create_table "organizations", force: :cascade do |t|
    t.string "name", null: false
    t.string "slug", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["slug"], name: "index_organizations_on_slug", unique: true
  end

  create_table "projects", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "name", null: false
    t.string "key", null: false
    t.text "description"
    t.string "color"
    t.integer "card_sequence", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id", "key"], name: "index_projects_on_organization_id_and_key", unique: true
    t.index ["organization_id"], name: "index_projects_on_organization_id"
  end

  create_table "repositories", force: :cascade do |t|
    t.bigint "project_id", null: false
    t.string "provider", null: false
    t.string "full_name", null: false
    t.string "clone_url"
    t.string "default_branch", default: "main", null: false
    t.string "html_url"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["project_id", "provider", "full_name"], name: "index_repositories_on_project_id_and_provider_and_full_name", unique: true
    t.index ["project_id"], name: "index_repositories_on_project_id"
  end

  create_table "rules", force: :cascade do |t|
    t.bigint "project_id", null: false
    t.bigint "column_id", null: false
    t.string "name"
    t.string "trigger", null: false
    t.boolean "enabled", default: true, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["column_id"], name: "index_rules_on_column_id"
    t.index ["project_id", "trigger"], name: "index_rules_on_project_id_and_trigger"
    t.index ["project_id"], name: "index_rules_on_project_id"
  end

  create_table "saved_repositories", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "clone_url", null: false
    t.string "name", null: false
    t.string "provider"
    t.string "full_name"
    t.string "html_url"
    t.string "default_branch"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id", "clone_url"], name: "index_saved_repositories_on_user_id_and_clone_url", unique: true
    t.index ["user_id"], name: "index_saved_repositories_on_user_id"
  end

  create_table "sprints", force: :cascade do |t|
    t.bigint "project_id", null: false
    t.string "name", null: false
    t.text "goal"
    t.date "starts_on"
    t.date "ends_on"
    t.string "state", default: "planned", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["project_id"], name: "index_sprints_on_project_id"
  end

  create_table "users", force: :cascade do |t|
    t.string "name", null: false
    t.string "email", null: false
    t.string "password_digest", null: false
    t.string "avatar_url"
    t.string "github_login"
    t.string "bitbucket_login"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "lower((email)::text)", name: "index_users_on_lower_email", unique: true
  end

  add_foreign_key "activities", "cards", on_delete: :nullify
  add_foreign_key "activities", "organizations", on_delete: :cascade
  add_foreign_key "activities", "projects", on_delete: :nullify
  add_foreign_key "activities", "users", column: "actor_id", on_delete: :nullify
  add_foreign_key "api_tokens", "users", on_delete: :cascade
  add_foreign_key "card_links", "cards", on_delete: :cascade
  add_foreign_key "cards", "cards", column: "parent_id", on_delete: :nullify
  add_foreign_key "cards", "columns"
  add_foreign_key "cards", "projects", on_delete: :cascade
  add_foreign_key "cards", "sprints", on_delete: :nullify
  add_foreign_key "cards", "users", column: "assignee_id", on_delete: :nullify
  add_foreign_key "cards", "users", column: "reporter_id", on_delete: :nullify
  add_foreign_key "columns", "projects", on_delete: :cascade
  add_foreign_key "comments", "cards", on_delete: :cascade
  add_foreign_key "comments", "users", column: "author_id", on_delete: :nullify
  add_foreign_key "invitations", "organizations", on_delete: :cascade
  add_foreign_key "invitations", "users", column: "invited_by_id", on_delete: :nullify
  add_foreign_key "memberships", "organizations", on_delete: :cascade
  add_foreign_key "memberships", "users", on_delete: :cascade
  add_foreign_key "notifications", "cards", on_delete: :cascade
  add_foreign_key "notifications", "comments", on_delete: :cascade
  add_foreign_key "notifications", "organizations", on_delete: :cascade
  add_foreign_key "notifications", "users", column: "actor_id", on_delete: :nullify
  add_foreign_key "notifications", "users", on_delete: :cascade
  add_foreign_key "oauth_handoffs", "users", on_delete: :cascade
  add_foreign_key "projects", "organizations", on_delete: :cascade
  add_foreign_key "repositories", "projects", on_delete: :cascade
  add_foreign_key "rules", "columns", on_delete: :cascade
  add_foreign_key "rules", "projects", on_delete: :cascade
  add_foreign_key "saved_repositories", "users", on_delete: :cascade
  add_foreign_key "sprints", "projects", on_delete: :cascade
end
