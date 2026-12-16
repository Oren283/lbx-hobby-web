"use client";
import { useEffect, useState } from "react";
import { Img } from "./ui";

const SIZES = "(max-width: 768px) 50vw, (max-width: 1100px) 33vw, 25vw";
const MAX_SLIDES = 5;
const STEP_MS = 1000;

/** Ảnh thẻ sản phẩm: rê chuột vào thì lần lượt chuyển sang ảnh kế tiếp (mờ dần), rời chuột thì về ảnh 1. */
export function ProductCardImage({ images, alt, sizes = SIZES }: { images: string[]; alt: string; sizes?: string }) {
  const pics = images.slice(0, MAX_SLIDES);
  const [hover, setHover] = useState(false);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (!hover || pics.length < 2) {
      setIdx(0);
      return;
    }
    setIdx(1); // sang ngay ảnh 2, sau đó đi tiếp theo vòng
    const t = setInterval(() => setIdx((i) => (i + 1) % pics.length), STEP_MS);
    return () => clearInterval(t);
  }, [hover, pics.length]);

  return (
    <div className="relative aspect-square w-full overflow-hidden" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <Img className="size-full" icon={40} src={pics[0]} alt={alt} sizes={sizes} />
      {pics.slice(1).map((src, k) => (
        <div key={src + k} className={`absolute inset-0 transition-opacity duration-500 ${idx === k + 1 ? "opacity-100" : "opacity-0"}`}>
          <Img className="size-full" icon={40} src={src} alt="" sizes={sizes} />
        </div>
      ))}
    </div>
  );
}
