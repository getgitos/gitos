# Lista personal de repos de cada usuario, para verlos en todos sus dispositivos.
# Solo guarda la URL y metadatos: nunca rutas locales ni tokens.
class CreateSavedRepositories < ActiveRecord::Migration[8.1]
  def change
    create_table :saved_repositories do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.string :clone_url, null: false
      t.string :name, null: false
      t.string :provider
      t.string :full_name
      t.string :html_url
      t.string :default_branch
      t.timestamps
    end
    add_index :saved_repositories, %i[user_id clone_url], unique: true
  end
end
