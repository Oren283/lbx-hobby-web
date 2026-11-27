# LBX HOBBY Web (Next.js + Tailwind CSS)

Dựng lại từ **LBX Hobby Design System**, gồm 2 ứng dụng Next.js **độc lập hoàn toàn** (mỗi app có `package.json`, `node_modules`, `.env` riêng) và đặc tả API cho backend Node.js + MongoDB dùng chung.

```
lbx-hobby-web/
├─ client/     Storefront cho khách: http://localhost:3000   (client/CLAUDE.md)
├─ admin/      Trang quản trị:       http://localhost:3001   (admin/CLAUDE.md)
├─ API.md      Đặc tả REST API cho cả 2 app (endpoint, auth, phân quyền, lỗi, nghiệp vụ, MongoDB)
├─ scripts/    dev.mjs: chạy song song 2 app
└─ package.json  chỉ chứa script tiện ích, không có dependency
```

Mỗi app: Next.js 16 (App Router, TypeScript), React 19, Tailwind CSS v4, lucide-react, font qua `next/font`. Design token nằm trong `app/theme.css` của từng app, dữ liệu mẫu và type trong `lib/data.ts`, HTTP client chờ backend trong `lib/api.ts`.

## Chạy

```bash
npm run install:all    # cài cho client/ và admin/
npm run dev            # chạy cả client (:3000) và admin (:3001)
npm run dev:client     # chỉ storefront
npm run dev:admin      # chỉ admin
npm run build          # build cả hai
npm run typecheck
```

Hoặc vào từng thư mục: `cd client && npm install && npm run dev`.

Biến môi trường (copy `.env.example` → `.env.local` trong từng app):
- `NEXT_PUBLIC_API_URL`: URL backend, ví dụ `http://localhost:4000/api/v1`. Dùng chung cho cả hai app.
- `NEXT_PUBLIC_STORE_URL` (admin): URL storefront cho nút "Mở website" / "Xem trên website".

Hai app deploy độc lập (ví dụ `shop.lbxhobby.vn` và `admin.lbxhobby.vn`), cùng gọi backend `api.lbxhobby.vn`.

### Tài khoản demo
- Khách: `khach@lbxhobby.vn` / `12345678`, hoặc tự đăng ký.
- Admin: `owner@` · `quanly@` · `banhang@` · `kho@` · `bientap@lbxhobby.vn`, mật khẩu `admin123`. Ô "Xem: …" trên thanh trên cùng đổi nhanh vai trò.

## Trang

**Client:** `/` trang chủ · `/danh-muc/[slug]` (lọc giá/thương hiệu/còn hàng, sắp xếp; `tat-ca`, `hang-moi-ve`, `hang-order`, `?q=` tìm kiếm) · `/san-pham/[slug]` (gallery, đánh giá, yêu thích, chi nhánh) · giỏ hàng dạng drawer · `/thanh-toan` (không header/footer, mã giảm giá, VietQR/COD) · `/dat-hang-thanh-cong/[code]` · `/dang-nhap`, `/dang-ky` · `/tai-khoan` (thông tin, đơn hàng + timeline + hủy đơn, yêu thích) · `/tin-tuc`, `/tin-tuc/[slug]` · `/cua-hang` (bản đồ).

**Admin:** `/login` · `/` tổng quan · `/don-hang`, `/don-hang/[code]` (luồng trạng thái, mã vận đơn, xác nhận thanh toán, hủy/hoàn tiền, in hóa đơn, xuất Excel) · `/san-pham` · `/danh-muc` · `/kho-hang` (có thể bán = tồn − đang giữ, nhập mua, kiểm kho, thẻ kho) · `/nha-cung-cap` · `/tin-tuc` · `/khach-hang` · `/danh-gia` · `/cua-hang` · `/khuyen-mai` · `/nhan-vien` (ma trận phân quyền) · `/nhat-ky` · `/ho-so` (đổi giao diện sáng/tối). Menu và quyền truy cập trang lọc theo vai trò.

## Dữ liệu và bước tiếp theo

Dữ liệu hiện là **dữ liệu mẫu + localStorage** (`client/lib/store.tsx`, `admin/lib/store.tsx`). Vì 2 app chạy khác origin, đơn đặt ở client **chưa** hiện sang admin cho tới khi nối backend chung.

Để chạy thật:
1. Viết backend Node.js + MongoDB theo [API.md](API.md): endpoint, JWT khách/nhân viên, phân quyền theo vai trò, mã lỗi, nghiệp vụ đơn hàng/kho/khuyến mãi, index MongoDB.
2. Thay các action trong `lib/store.tsx` của từng app bằng lời gọi qua `lib/api.ts`, giữ nguyên interface của context (bảng ánh xạ ở API.md §9).
3. Kiểm tra quyền phía server (hiện chỉ chặn ở giao diện). Có thể thêm `proxy.ts` (middleware của Next 16) để chặn route admin khi chưa đăng nhập.
4. Thay ô ảnh placeholder bằng ảnh thật (`next/image` + S3/Cloudinary, endpoint `POST /admin/uploads`). Thông tin VietQR lấy từ response `POST /orders` thay cho hằng `BANK` trong `client/app/thanh-toan/page.tsx`.
