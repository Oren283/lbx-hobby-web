import crypto from "node:crypto";

// API.md §5: mỗi request có requestId, trả qua header X-Request-Id và ghi kèm log lỗi.
export function requestId(req, res, next) {
  req.id = req.get("x-request-id") || crypto.randomUUID();
  res.set("X-Request-Id", req.id);
  next();
}
