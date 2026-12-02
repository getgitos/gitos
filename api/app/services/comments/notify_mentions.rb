module Comments
  # Notifies members @mentioned in a comment (only those not already notified for it).
  module NotifyMentions
    module_function

    def call!(comment, actor:)
      card = comment.card
      already = Notification.where(comment_id: comment.id, kind: "mentioned").pluck(:user_id)
      Mentions.resolve(comment.body, card.project.organization_id).each do |user|
        next if already.include?(user.id)

        Notifier.notify!(user:, kind: "mentioned", actor:, card:, comment:, data: { key: card.key, title: card.title, excerpt: comment.body.to_s.truncate(140) })
      end
    end
  end
end
