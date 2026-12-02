class Comment < ApplicationRecord
  belongs_to :card
  belongs_to :author, class_name: "User", optional: true

  validates :body, presence: true, length: { maximum: 20_000 }
end
