// API.md §1.3: envelope { data } và { data, meta } cho danh sách.
export const ok = (res, data, status = 200) => res.status(status).json({ data });
export const created = (res, data) => ok(res, data, 201);
export const noContent = (res) => res.status(204).end();
export const paged = (res, data, { page, limit, total }, extraMeta = {}) =>
  res.json({ data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), ...extraMeta } });
