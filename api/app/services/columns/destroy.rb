module Columns
  # Deletes a column. If it has cards, `move_to_column_id` is required.
  class Destroy < ApplicationService
    def initialize(user:, id:, move_to_column_id: nil)
      @user = user
      @id = id
      @move_to_column_id = move_to_column_id
    end

    def call
      column = Access.project_child!(@user, Column, @id)
      project = column.project
      authorize!(@user, project.organization_id, "project.manage")

      transaction do
        if column.cards.exists?
          target = project.columns.where.not(id: column.id).find_by(id: @move_to_column_id)
          invalid!(:move_to_column_id, "is required (another column of this project) because the column has cards") unless target
          offset = target.cards.maximum(:position).to_f + 1
          column.cards.update_all([ "column_id = ?, position = position + ?", target.id, offset ])
        end
        column.destroy!
        project.columns.reload.each_with_index { |c, i| c.update_column(:position, i) if c.position != i }
        record(action: "column.deleted", organization: project.organization_id, actor: @user, subject: column, project:, data: { name: column.name, moved_to: @move_to_column_id })
      end
      true
    end
  end
end
