module Health
  class Show < ApplicationService
    def call
      ActiveRecord::Base.connection.select_value("SELECT 1")
      { status: "ok", database: "ok", time: Time.current }
    end
  end
end
