// API.md §1.5: giá trị enum dùng mã tiếng Anh viết hoa, UI tự map sang nhãn tiếng Việt.
export const SHIP_STATUS = ["PENDING", "PROCESSING", "SHIPPING", "DELIVERED", "CANCELLED"];
export const PAY_STATUS = ["UNPAID", "DEPOSITED", "PAID", "REFUNDED"];
export const PAYMENT_METHOD = ["VIETQR", "VNPAY", "COD"];
export const DELIVERY_METHOD = ["SHIP", "PICKUP"];
export const PRODUCT_STATUS = ["ACTIVE", "HIDDEN", "DISCONTINUED"];
export const REVIEW_STATUS = ["APPROVED", "HIDDEN"];
export const POST_STATUS = ["PUBLISHED", "DRAFT", "SCHEDULED"];
export const PROMO_TYPE = ["PERCENT", "AMOUNT", "FREESHIP"];
export const PROMO_STATUS = ["ACTIVE", "PAUSED", "EXPIRED"];
export const STORE_STATUS = ["OPEN", "CLOSED"];
export const SUPPLIER_STATUS = ["ACTIVE", "INACTIVE"];
export const STOCK_DIR = ["IN", "OUT", "ADJ"];
export const STOCK_MOVE_TYPE = ["PURCHASE", "SALE", "RETURN", "STOCKTAKE", "TRANSFER", "ISSUE"];
// Giao dịch thanh toán (API.md §2.17, §8.19)
export const PAYMENT_TX_STATUS = ["PENDING", "SUCCESS", "FAILED", "EXPIRED"];
export const PAYMENT_TX_KIND = ["FULL", "DEPOSIT", "REMAINDER", "REFUND"];
export const PAYMENT_TX_METHOD = ["VIETQR", "VNPAY", "COD", "CASH", "BANK"];
export const PAYMENT_TX_SOURCE = ["CHECKOUT", "WEBHOOK", "IPN", "RETURN", "MANUAL", "MIGRATION"];
// Đợt đặt trước (API.md §2.19, §8.20)
export const PREORDER_STATUS = ["OPEN", "CLOSED", "RELEASED", "ARRIVED", "COMPLETED", "CANCELLED"];

// Đổi trả (API.md §2.26, §8.23)
export const RETURN_STATUS = ["REQUESTED", "APPROVED", "REJECTED", "RECEIVED", "COMPLETED"];
export const RETURN_REASON = ["DEFECT", "WRONG_ITEM", "MISSING_PARTS", "DAMAGED_SHIPPING", "CHANGED_MIND"];
export const RETURN_RESOLUTION = ["REFUND", "EXCHANGE"];
export const RETURN_LABEL = { REQUESTED: "Chờ duyệt", APPROVED: "Đã duyệt, chờ nhận hàng", REJECTED: "Từ chối", RECEIVED: "Đã nhận hàng trả", COMPLETED: "Hoàn tất" };

// Nhãn tiếng Việt (khớp admin/lib/data.ts), dùng cho CSV xuất đơn hàng.
export const SHIP_LABEL = { PENDING: "Chờ xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", DELIVERED: "Đã giao hàng", CANCELLED: "Đã hủy" };
export const PAY_LABEL = { UNPAID: "Chờ thanh toán", DEPOSITED: "Đã đặt cọc", PAID: "Đã thanh toán", REFUNDED: "Hoàn tiền" };
export const CARRIERS = ["GHN", "GHTK", "Viettel Post", "J&T"];
