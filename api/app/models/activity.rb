class Activity < ApplicationRecord
  belongs_to :organization
  belongs_to :project, optional: true
  belongs_to :card, optional: true
  belongs_to :actor, class_name: "User", optional: true
end
