module CardLinks
  # Dedup key for a link: kind + repository + (number for PRs/issues, ref otherwise).
  module Identity
    module_function

    def for(attrs)
      kind = attrs[:kind].to_s
      target = %w[pull_request issue].include?(kind) && attrs[:number].present? ? "##{attrs[:number].to_i}" : attrs[:ref].to_s
      [ kind, attrs[:repository].to_s.downcase, target ].join(":")
    end
  end
end
