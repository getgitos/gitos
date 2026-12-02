# Simple page/per_page pagination. Returns records plus totals for headers.
class Paginate
  DEFAULT_PER_PAGE = 50
  MAX_PER_PAGE = 200

  Page = Data.define(:records, :total, :page, :per_page)

  def self.call(scope, page: nil, per_page: nil)
    page = [ page.to_i, 1 ].max
    per_page = per_page.to_i.positive? ? [ per_page.to_i, MAX_PER_PAGE ].min : DEFAULT_PER_PAGE
    total = scope.unscope(:select, :order, :includes, :preload).count
    total = total.size if total.is_a?(Hash)
    Page.new(records: scope.offset((page - 1) * per_page).limit(per_page).to_a, total:, page:, per_page:)
  end
end
