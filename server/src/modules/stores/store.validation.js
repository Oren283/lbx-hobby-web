import { z } from "zod";
import { STORE_STATUS } from "../../constants/enums.js";

// API.md §7.12
export const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, { error: "Mã cửa hàng không hợp lệ." }) });

const fields = {
  name: z.string().trim().min(1, { error: "Vui lòng nhập tên cửa hàng." }).max(120),
  province: z.string().trim().min(1, { error: "Vui lòng nhập tỉnh thành." }).max(100),
  address: z.string().trim().min(1, { error: "Vui lòng nhập địa chỉ." }).max(300),
  phone: z.string().trim().max(30).regex(/^[+\d\s().-]*$/, { error: "Số điện thoại không hợp lệ." }),
  mapQuery: z.string().trim().max(300),
  status: z.enum(STORE_STATUS),
};

export const createBody = z.object({
  ...fields,
  phone: fields.phone.optional().default(""),
  mapQuery: fields.mapQuery.optional().default(""),
  status: fields.status.default("OPEN"),
});
export const updateBody = z.object(fields).partial();
