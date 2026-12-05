Rails.application.routes.draw do
  namespace :api, defaults: { format: :json } do
    namespace :v1 do
      get "health", to: "health#show"

      post "auth/signup", to: "auth#signup"
      post "auth/login", to: "auth#login"
      delete "auth/logout", to: "auth#logout"

      get "me", to: "me#show"
      patch "me", to: "me#update"
      delete "me", to: "me#destroy"
      get "me/repositories", to: "saved_repositories#index"
      post "me/repositories", to: "saved_repositories#create"
      delete "me/repositories/:id", to: "saved_repositories#destroy"

      post "oauth/:provider/start", to: "oauth#start", constraints: { provider: /github|bitbucket/ }
      get "oauth/:provider/callback", to: "oauth#callback", constraints: { provider: /github|bitbucket/ }
      post "oauth/:provider/refresh", to: "oauth#refresh", constraints: { provider: /github|bitbucket/ }
      get "oauth/handoffs/:id", to: "oauth#show"

      resources :organizations, except: %i[new edit] do
        get :permissions, on: :member
        resources :memberships, only: %i[index create update destroy]
        resources :invitations, only: %i[index]
        resources :projects, only: %i[index create]
        get "audit_logs", to: "audit_logs#index"
      end

      resources :invitations, only: %i[destroy], param: :id
      post "invitations/:token/accept", to: "invitations#accept", as: :accept_invitation

      resources :projects, only: %i[show update destroy] do
        member do
          get :board
          get :timeline
        end
        resources :repositories, only: %i[index create], shallow: true
        resources :columns, only: %i[index create] do
          patch :reorder, on: :collection
        end
        resources :cards, only: %i[index create]
        resources :sprints, only: %i[index create]
        resources :rules, only: %i[index create]
        resources :events, only: %i[create]
        get "activities", to: "activities#index"
      end

      resources :repositories, only: %i[show update destroy]
      resources :columns, only: %i[show update destroy]
      resources :sprints, only: %i[show update destroy]
      resources :rules, only: %i[show update destroy]

      get "cards/by_key/:key", to: "cards#by_key", as: :card_by_key
      resources :cards, only: %i[show update destroy] do
        patch :move, on: :member
        resources :links, controller: "card_links", only: %i[index create update destroy], shallow: true
        resources :comments, only: %i[index create update destroy], shallow: true
        get "activities", to: "activities#index"
        # Nested aliases of the shallow member routes above.
        patch "links/:id", to: "card_links#update"
        delete "links/:id", to: "card_links#destroy"
        patch "comments/:id", to: "comments#update"
        delete "comments/:id", to: "comments#destroy"
      end

      resources :notifications, only: %i[index] do
        patch :read, on: :member
        post :read_all, on: :collection
      end
    end
  end
end
