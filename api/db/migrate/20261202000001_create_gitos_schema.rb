class CreateGitosSchema < ActiveRecord::Migration[8.1]
  def change
    create_table :users do |t|
      t.string :name, null: false
      t.string :email, null: false
      t.string :password_digest, null: false
      t.string :avatar_url
      t.string :github_login
      t.string :bitbucket_login
      t.timestamps
    end
    add_index :users, "lower(email)", unique: true, name: "index_users_on_lower_email"

    create_table :api_tokens do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.string :token_digest, null: false
      t.string :user_agent
      t.datetime :last_used_at
      t.datetime :expires_at
      t.timestamps
    end
    add_index :api_tokens, :token_digest, unique: true

    create_table :organizations do |t|
      t.string :name, null: false
      t.string :slug, null: false
      t.timestamps
    end
    add_index :organizations, :slug, unique: true

    create_table :memberships do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.string :role, null: false, default: "developer"
      t.timestamps
    end
    add_index :memberships, %i[organization_id user_id], unique: true

    create_table :invitations do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :invited_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :email, null: false
      t.string :role, null: false, default: "developer"
      t.string :token, null: false
      t.datetime :accepted_at
      t.datetime :expires_at
      t.timestamps
    end
    add_index :invitations, :token, unique: true
    add_index :invitations, "organization_id, lower(email)", name: "index_invitations_on_org_and_email"

    create_table :projects do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.string :key, null: false
      t.text :description
      t.string :color
      t.integer :card_sequence, null: false, default: 0
      t.timestamps
    end
    add_index :projects, %i[organization_id key], unique: true

    create_table :repositories do |t|
      t.references :project, null: false, foreign_key: { on_delete: :cascade }
      t.string :provider, null: false
      t.string :full_name, null: false
      t.string :clone_url
      t.string :default_branch, null: false, default: "main"
      t.string :html_url
      t.timestamps
    end
    add_index :repositories, %i[project_id provider full_name], unique: true

    create_table :columns do |t|
      t.references :project, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.integer :position, null: false, default: 0
      t.string :git_state, null: false, default: "none"
      t.integer :wip_limit
      t.timestamps
    end
    add_index :columns, %i[project_id position]

    create_table :sprints do |t|
      t.references :project, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.text :goal
      t.date :starts_on
      t.date :ends_on
      t.string :state, null: false, default: "planned"
      t.timestamps
    end

    create_table :cards do |t|
      t.references :project, null: false, foreign_key: { on_delete: :cascade }
      t.references :column, null: false, foreign_key: true
      t.references :sprint, foreign_key: { on_delete: :nullify }
      t.references :parent, foreign_key: { to_table: :cards, on_delete: :nullify }
      t.references :assignee, foreign_key: { to_table: :users, on_delete: :nullify }
      t.references :reporter, foreign_key: { to_table: :users, on_delete: :nullify }
      t.integer :number, null: false
      t.string :key, null: false
      t.string :title, null: false
      t.text :description
      t.string :kind, null: false, default: "feature"
      t.string :priority, null: false, default: "medium"
      t.float :position, null: false, default: 0
      t.string :labels, array: true, null: false, default: []
      t.integer :estimate
      t.date :start_on
      t.date :due_on
      t.timestamps
    end
    add_index :cards, %i[project_id number], unique: true
    add_index :cards, :key
    add_index :cards, %i[column_id position]
    add_index :cards, :labels, using: :gin

    create_table :card_links do |t|
      t.references :card, null: false, foreign_key: { on_delete: :cascade }
      t.string :kind, null: false
      t.string :provider
      t.string :repository
      t.string :ref
      t.integer :number
      t.string :url
      t.string :state
      t.string :title
      t.string :identity, null: false
      t.timestamps
    end
    add_index :card_links, %i[card_id identity], unique: true

    create_table :comments do |t|
      t.references :card, null: false, foreign_key: { on_delete: :cascade }
      t.references :author, foreign_key: { to_table: :users, on_delete: :nullify }
      t.text :body, null: false
      t.datetime :edited_at
      t.timestamps
    end

    create_table :rules do |t|
      t.references :project, null: false, foreign_key: { on_delete: :cascade }
      t.references :column, null: false, foreign_key: { on_delete: :cascade }
      t.string :name
      t.string :trigger, null: false
      t.boolean :enabled, null: false, default: true
      t.timestamps
    end
    add_index :rules, %i[project_id trigger]

    create_table :activities do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :project, foreign_key: { on_delete: :nullify }
      t.references :card, foreign_key: { on_delete: :nullify }
      t.references :actor, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :action, null: false
      t.string :subject_type
      t.bigint :subject_id
      t.jsonb :data, null: false, default: {}
      t.datetime :created_at, null: false
    end
    add_index :activities, %i[organization_id created_at]
    add_index :activities, %i[subject_type subject_id]

    create_table :notifications do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.references :actor, foreign_key: { to_table: :users, on_delete: :nullify }
      t.references :organization, foreign_key: { on_delete: :cascade }
      t.references :card, foreign_key: { on_delete: :cascade }
      t.references :comment, foreign_key: { on_delete: :cascade }
      t.string :kind, null: false
      t.jsonb :data, null: false, default: {}
      t.datetime :read_at
      t.timestamps
    end
    add_index :notifications, %i[user_id read_at]
  end
end
