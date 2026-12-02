module Columns
  # Sets column order from the full list of column ids.
  class Reorder < ApplicationService
    def initialize(user:, project_id:, column_ids:)
      @user = user
      @project_id = project_id
      @column_ids = Array(column_ids).map(&:to_i)
    end

    def call
      project = Access.project!(@user, @project_id)
      authorize!(@user, project.organization_id, "project.manage")
      existing = project.columns.pluck(:id)
      unless @column_ids.sort == existing.sort
        raise Errors::Validation.new("column_ids must list every column of the project exactly once", details: { column_ids: [ "must contain #{existing.size} ids" ] })
      end

      transaction do
        @column_ids.each_with_index { |id, index| Column.where(id:).update_all(position: index, updated_at: Time.current) }
        record(action: "columns.reordered", organization: project.organization_id, actor: @user, project:, data: { column_ids: @column_ids })
      end
      project.columns.reload
    end
  end
end
