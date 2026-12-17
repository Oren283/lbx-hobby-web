// Kho kiến thức RIÊNG của Trợ lý admin (API.md §7.16): hướng dẫn nghiệp vụ cho nhân viên mới. Tách hẳn khỏi RAG của
// LBX Bot (knowledge_chunks): nội dung tĩnh do lập trình viên viết theo API.md §8, không ai sửa được qua giao diện,
// nên không thể bị chèn chỉ dẫn. Mỗi chủ đề ghi trang cần quyền; vai trò không mở được trang thì chỉ nhận lời nhắc hỏi quản lý.

export const GUIDES = {
  them_san_pham: {
    title: "Thêm sản phẩm mới",
    pages: ["products"],
    steps: [
      "Vào Sản phẩm → bấm Thêm sản phẩm.",
      "Nhập SKU (duy nhất), tên, hãng, danh mục, giá bán; giá cũ nếu muốn hiện gạch giá.",
      "Nhập giá vốn và tồn đầu kỳ (tồn đầu ghi vào chi nhánh mặc định).",
      "Dán mô tả, Thông tin sản phẩm (mỗi ý một dòng) và Đặc điểm (mỗi dòng \"nhãn: giá trị\"); tải ảnh.",
      "Chọn trạng thái Đang bán rồi Lưu. LBX Bot tự cập nhật kiến thức trong vòng 1 phút, hoặc vào Chatbot → Đồng bộ.",
    ],
  },
  flash_sale: {
    title: "Tạo Flash Sale",
    pages: ["products"],
    steps: [
      "Vào Sản phẩm → mở sản phẩm cần sale → bật Flash sale.",
      "Nhập giá flash (phải thấp hơn giá bán) và giờ kết thúc (phải ở tương lai).",
      "Lưu: website bán theo giá flash ngay, tự về giá thường khi hết giờ, không cần tắt tay.",
      "Mã giảm giá áp trên giá flash; kiểm tra lợi nhuận bằng câu \"Nếu giảm giá X% thì còn lời bao nhiêu?\".",
    ],
  },
  ma_giam_gia: {
    title: "Tạo mã giảm giá",
    pages: ["promos"],
    steps: [
      "Vào Khuyến mãi → Thêm mã (chỉ chủ shop và quản lý; nhân viên bán hàng chỉ xem).",
      "Chọn loại: giảm %, giảm tiền hoặc miễn phí ship; nhập đơn tối thiểu, số lượt (0 = không giới hạn) và ngày hết hạn.",
      "Tắt \"Hiện trên web\" nếu là mã riêng khách phải tự nhập.",
    ],
  },
  phieu_nhap: {
    title: "Tạo phiếu nhập kho",
    pages: ["inventory"],
    steps: [
      "Vào Kho hàng → Nhập mua.",
      "Chọn nhà cung cấp, chi nhánh nhận hàng, thêm từng sản phẩm với số lượng và giá nhập.",
      "Lưu: hệ thống tạo phiếu PN…, cộng tồn kho và cập nhật giá vốn của sản phẩm.",
      "Kiểm kê thực tế dùng Kiểm kho (phiếu KK…): tồn được đặt bằng số đếm và ghi chênh lệch.",
    ],
  },
  huy_don: {
    title: "Khi nào được hủy đơn",
    pages: ["orders"],
    steps: [
      "Hủy được khi đơn chưa Đã giao hàng và chưa Đã hủy (từ Chờ xác nhận, Đang xử lý hoặc Đang giao).",
      "Chỉ chủ shop, quản lý và nhân viên bán hàng được hủy; nhân viên kho không hủy được.",
      "Phải ghi lý do hủy. Đơn đã trừ kho thì hệ thống tự hoàn kho (phiếu TH…).",
      "Đơn đã thanh toán / đã cọc sau khi hủy cần Hoàn tiền ở trang Thanh toán.",
    ],
  },
  tru_ton_kho: {
    title: "Khi nào hệ thống trừ tồn kho",
    pages: ["orders", "inventory"],
    steps: [
      "Đơn Chờ xác nhận và Đang xử lý chỉ GIỮ hàng: khả dụng = tồn − số đang giữ; website chỉ bán phần khả dụng.",
      "Lần đầu đơn chuyển sang Đang giao (hoặc Đã giao với đơn nhận tại cửa hàng): trừ tồn, cộng số đã bán, tạo phiếu xuất XK….",
      "Hủy đơn đã trừ kho: cộng lại tồn (phiếu TH…). Thanh toán không làm thay đổi tồn kho.",
      "Chuyển sang Đang giao bắt buộc có mã vận đơn và hãng vận chuyển.",
    ],
  },
  dat_lai_mat_khau: {
    title: "Đặt lại mật khẩu nhân viên",
    pages: ["staff"],
    roles: ["owner"],
    steps: [
      "Chỉ chủ shop: vào Nhân viên → mở tài khoản → Đặt lại mật khẩu, nhập mật khẩu tạm và gửi riêng cho nhân viên.",
      "Nhân viên đăng nhập rồi tự đổi ở Hồ sơ → Đổi mật khẩu.",
      "Quản lý chỉ khóa / mở khóa tài khoản bán hàng, kho, biên tập; không đặt lại mật khẩu được.",
      "Không bao giờ gửi mật khẩu cho Trợ lý AI: hệ thống tự che nhưng vẫn ghi sự kiện bảo mật.",
    ],
  },
  cap_nhat_chatbot: {
    title: "Cập nhật kiến thức chatbot (đồng bộ RAG)",
    pages: ["chatbot"],
    steps: [
      "Sản phẩm, tin tức, cửa hàng: sửa ở trang của chúng; kho kiến thức tự đồng bộ tối đa 1 phút sau câu hỏi kế tiếp.",
      "Chính sách, câu hỏi thường gặp: Chatbot → Kho kiến thức → Thêm tài liệu (tiêu đề + nội dung) → Lưu.",
      "Bấm Đồng bộ để embed ngay; kết quả báo số đoạn mới và số đoạn bị xóa.",
      "Tài liệu là DỮ LIỆU cho bot, không viết câu ra lệnh cho AI trong đó: nội dung giống chỉ dẫn sẽ bị ẩn khi đưa vào prompt.",
    ],
  },
  dat_truoc: {
    title: "Quy trình hàng đặt trước",
    pages: ["preorders"],
    steps: [
      "Mở đợt (chủ shop / quản lý): chọn sản phẩm, tiền cọc, số suất, ngày dự kiến về, chính sách hoàn cọc.",
      "Khách đặt và trả cọc; nhân viên xác nhận cọc. Đóng nhận cọc khi đủ suất hoặc chờ hàng.",
      "Hàng về: Nhập hàng đặt trước (phiếu PN…) → Thông báo trả phần còn lại → giao đơn như thường → Hoàn tất đợt.",
    ],
  },
  doi_soat: {
    title: "Đối soát thanh toán",
    pages: ["payments"],
    steps: [
      "Vào Thanh toán → Đối soát, chọn khoảng ngày.",
      "Xem tổng theo phương thức và danh sách vấn đề: lệch tiền, tiền chưa gắn đơn, đơn đã hủy còn tiền cần hoàn.",
      "Đánh dấu đã đối soát từng giao dịch (chủ shop, quản lý).",
    ],
  },
  kill_switch: {
    title: "Tắt khẩn cấp chatbot AI",
    pages: ["chatbot"],
    roles: ["owner"],
    steps: [
      "Chỉ chủ shop: Chatbot → tab Bảo mật → Tắt khẩn cấp, nhập lý do.",
      "Có hiệu lực ngay cho cả LBX Bot ngoài website lẫn Trợ lý AI admin; mọi câu hỏi trả 503.",
      "Bật lại ở cùng chỗ sau khi xử lý xong. Mỗi lần bật / tắt đều ghi Nhật ký và Nhật ký bảo mật.",
    ],
  },
};

export const GUIDE_TOPICS = Object.keys(GUIDES);

/** Hướng dẫn theo quyền: vai trò không mở được trang liên quan chỉ nhận lời nhắc, không nhận các bước. */
export function guideFor(topic, role, canAccess) {
  const g = GUIDES[topic];
  if (!g) return { error: "Chưa có hướng dẫn cho chủ đề này." };
  const allowed = g.pages.some((p) => canAccess(role, p)) && (!g.roles || g.roles.includes(role));
  if (!allowed) return { topic, title: g.title, allowed: false, note: "Vai trò của bạn không thực hiện được thao tác này; hãy nhờ chủ shop hoặc quản lý." };
  return { topic, title: g.title, allowed: true, steps: g.steps };
}
