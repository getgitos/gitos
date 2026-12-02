# Finds @handles in markdown and resolves them to organization members.
# A member's handles: github_login, bitbucket_login and the local part of the email.
module Mentions
  PATTERN = /(?<![\w.@])@([A-Za-z0-9][A-Za-z0-9_.\-]*[A-Za-z0-9]|[A-Za-z0-9])/

  module_function

  def handles(text)
    text.to_s.gsub(/```.*?```/m, "").gsub(/`[^`]*`/, "").scan(PATTERN).flatten.map(&:downcase).uniq
  end

  def resolve(text, organization_id)
    found = handles(text)
    return [] if found.empty?

    User.joins(:memberships).where(memberships: { organization_id: })
      .where("lower(users.github_login) IN (:h) OR lower(users.bitbucket_login) IN (:h) OR lower(split_part(users.email, '@', 1)) IN (:h)", h: found)
      .distinct.to_a
  end
end
