// API.md §5: mọi lỗi trả về { error: { code, message, details? } }, message tiếng Việt hiển thị thẳng lên UI.
export const ERRORS = {
  VALIDATION_ERROR: [400, "Dữ liệu không hợp lệ."],
  BAD_REQUEST: [400, "Yêu cầu không hợp lệ."],
  UNAUTHENTICATED: [401, "Vui lòng đăng nhập."],
  TOKEN_EXPIRED: [401, "Phiên đăng nhập đã hết hạn."],
  INVALID_CREDENTIALS: [401, "Email hoặc mật khẩu không đúng."],
  FORBIDDEN: [403, "Bạn không có quyền thực hiện thao tác này."],
  ACCOUNT_DISABLED: [403, "Tài khoản đã bị khóa."],
  NOT_FOUND: [404, "Không tìm thấy dữ liệu."],
  CONFLICT: [409, "Dữ liệu đã tồn tại."],
  EMAIL_TAKEN: [409, "Email đã được đăng ký."],
  INVALID_TRANSITION: [409, "Không thể chuyển trạng thái đơn hàng."],
  IN_USE: [409, "Dữ liệu đang được sử dụng, không thể xóa."],
  VERSION_CONFLICT: [409, "Dữ liệu đã được người khác cập nhật, vui lòng tải lại."],
  OUT_OF_STOCK: [422, "Sản phẩm không đủ hàng."],
  PRICE_CHANGED: [422, "Giá sản phẩm đã thay đổi."],
  PROMO_NOT_FOUND: [422, "Mã giảm giá không tồn tại."],
  PROMO_EXPIRED: [422, "Mã giảm giá đã hết hạn."],
  PROMO_EXHAUSTED: [422, "Mã giảm giá đã hết lượt sử dụng."],
  PROMO_MIN_ORDER: [422, "Đơn hàng chưa đạt giá trị tối thiểu để dùng mã này."],
  TRACKING_REQUIRED: [422, "Cần nhập mã vận đơn trước khi giao."],
  ORDER_NOT_CANCELLABLE: [422, "Đơn hàng đã được xử lý, không thể hủy."],
  INSUFFICIENT_STOCK: [422, "Chi nhánh không đủ hàng."],
  RETURN_NOT_ALLOWED: [422, "Đơn hàng không đủ điều kiện đổi trả."],
  REVIEW_NOT_ALLOWED: [403, "Chỉ khách đã mua và nhận sản phẩm này mới được đánh giá."],
  PAYLOAD_TOO_LARGE: [413, "Tệp quá lớn."],
  RATE_LIMITED: [429, "Bạn thao tác quá nhanh, vui lòng thử lại sau."],
  CHAT_QUOTA: [429, "LBX Bot đã hết lượt hỏi hôm nay. Bạn quay lại ngày mai, hoặc gọi hotline / nhắn Zalo 0326186094 nhé."],
  PAYMENT_UNAVAILABLE: [503, "Thanh toán VNPay đang tạm ngưng, vui lòng chọn phương thức khác."],
  AI_UNAVAILABLE: [503, "Trợ lý AI đang bận, vui lòng thử lại sau."],
  INTERNAL: [500, "Có lỗi xảy ra, vui lòng thử lại."],
};

export class ApiError extends Error {
  /**
   * @param {keyof ERRORS} code
   * @param {string} [message] ghi đè message mặc định
   * @param {object} [details]
   */
  constructor(code, message, details) {
    const [status, defaultMessage] = ERRORS[code] ?? ERRORS.INTERNAL;
    super(message ?? defaultMessage);
    this.code = ERRORS[code] ? code : "INTERNAL";
    this.status = status;
    this.details = details;
  }
}

export const notFound = (message) => new ApiError("NOT_FOUND", message);
export const forbidden = (message) => new ApiError("FORBIDDEN", message);
