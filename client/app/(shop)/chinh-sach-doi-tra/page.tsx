import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumb } from "@/components/ui";
import { RETURN_DAYS, RETURN_REASON_LABEL } from "@/lib/data";

export const metadata: Metadata = {
  title: "Chính sách đổi trả",
  description: `Đổi trả miễn phí trong ${RETURN_DAYS} ngày kể từ khi nhận hàng tại LBX HOBBY: điều kiện, cách gửi yêu cầu và thời gian xử lý.`,
};

/** Chính sách đổi trả (API.md §8.23). Nội dung tĩnh, khớp quy tắc server. */
export default function ReturnPolicyPage() {
  return (
    <div className="flex flex-col gap-5 px-4 pb-16 pt-5">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Chính sách đổi trả" }]} />
      <article className="flex max-w-[860px] flex-col gap-4 rounded-lg bg-white p-5 text-[15px] leading-7 md:p-8">
        <h1 className="text-2xl font-medium">Chính sách đổi trả</h1>
        <p>LBX HOBBY nhận đổi trả miễn phí trong <b>{RETURN_DAYS} ngày</b> kể từ khi đơn hàng được giao thành công (hoặc khách nhận tại cửa hàng).</p>
        <h2 className="text-lg font-medium text-accent">Trường hợp được đổi trả</h2>
        <ul className="list-disc pl-6">
          {Object.values(RETURN_REASON_LABEL).map((l) => <li key={l}>{l}</li>)}
        </ul>
        <h2 className="text-lg font-medium text-accent">Điều kiện</h2>
        <ul className="list-disc pl-6">
          <li>Sản phẩm còn đủ hộp, runner, phụ kiện và sách hướng dẫn; chưa sơn, chưa cắt runner (trừ lỗi phát hiện khi lắp).</li>
          <li>Đổi ý chỉ áp dụng cho sản phẩm còn nguyên seal.</li>
          <li>Số lượng đổi trả không vượt quá số lượng đã mua trong đơn. Mỗi đơn xử lý một yêu cầu tại một thời điểm.</li>
        </ul>
        <h2 className="text-lg font-medium text-accent">Cách gửi yêu cầu</h2>
        <ol className="list-decimal pl-6">
          <li>Mở đơn hàng: <Link href="/tai-khoan/don-hang" className="text-accent">Đơn hàng của tôi</Link> (khi đã đăng nhập) hoặc <Link href="/tra-cuu-don-hang" className="text-accent">Kiểm tra đơn hàng</Link> bằng mã đơn và số điện thoại hoặc email đặt hàng.</li>
          <li>Bấm <b>Yêu cầu đổi trả</b>, chọn sản phẩm, lý do và hình thức (đổi sản phẩm mới hoặc hoàn tiền), mô tả tình trạng.</li>
          <li>LBX HOBBY duyệt yêu cầu và hướng dẫn gửi hàng về. Khi nhận được hàng, chúng tôi gửi sản phẩm thay thế hoặc hoàn tiền qua chuyển khoản.</li>
        </ol>
        <p className="text-sm text-gray-500">Trạng thái yêu cầu (Chờ duyệt → Đã duyệt → Đã nhận hàng trả → Hoàn tất) hiển thị ngay trong trang đơn hàng.</p>
      </article>
    </div>
  );
}
