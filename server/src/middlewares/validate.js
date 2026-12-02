import { z } from "zod";

/**
 * Kiểm tra req.body / req.query / req.params bằng zod. Giá trị đã parse (trim, coerce, default)
 * ghi đè lại vào req. Express 5: req.query là getter nên phải defineProperty.
 *
 * router.post("/", validate({ body: schema }), controller)
 */
export const validate = (schemas) => (req, _res, next) => {
  for (const key of ["params", "query", "body"]) {
    if (!schemas[key]) continue;
    const schema = schemas[key] instanceof z.ZodType ? schemas[key] : z.object(schemas[key]);
    const value = schema.parse(req[key] ?? {}); // ZodError → errorHandler → 400 VALIDATION_ERROR
    Object.defineProperty(req, key, { value, writable: true, configurable: true, enumerable: true });
  }
  next();
};
