import type { NextConfig } from "next";

/**
 * Ảnh sản phẩm từ Cloudinary được next/image tối ưu. Đặt NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME để chỉ cho phép
 * ảnh của đúng tài khoản shop; nếu không, endpoint /_next/image có thể bị dùng để tối ưu ảnh Cloudinary bất kỳ.
 * Ảnh lưu local khi dev (http://localhost:4000/uploads/...) hiển thị thẳng (unoptimized, xem components/ui.tsx),
 * vì Next 16 chặn tối ưu ảnh từ địa chỉ local (images.dangerouslyAllowLocalIP, không nên bật).
 */
const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;

const nextConfig: NextConfig = {
  devIndicators: false,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com", pathname: cloud ? `/${cloud}/**` : "/**" }],
  },
};

export default nextConfig;
