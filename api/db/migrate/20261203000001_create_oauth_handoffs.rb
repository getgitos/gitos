# Traspaso de corta vida del login OAuth: el servidor intercambia el código por un
# token, lo guarda cifrado unos segundos y el dispositivo que inició el login lo
# retira una sola vez (se borra al entregarlo o a los 10 minutos).
class CreateOauthHandoffs < ActiveRecord::Migration[8.1]
  def change
    create_table :oauth_handoffs do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.string :provider, null: false
      t.string :state, null: false
      t.string :status, null: false, default: "pending"
      t.text :payload
      t.string :error
      t.datetime :expires_at, null: false
      t.timestamps
    end
    add_index :oauth_handoffs, :state, unique: true
    add_index :oauth_handoffs, :expires_at
  end
end
