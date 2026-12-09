"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";

const BG_KEY = "me_hub_bg";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片解析失败"));
    img.src = src;
  });
}

async function fileToDataUrl(file: File): Promise<string> {
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
  try {
    const img = await loadImage(raw);
    const max = 1600;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return raw;
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } catch {
    return raw;
  }
}

/** 本地选择照片作为聚合页背景，压缩后存 localStorage（me_hub_bg）。 */
export function useMeHubBackground() {
  const [bg, setBg] = useState<string>("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(BG_KEY);
      if (saved) setBg(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const choose = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp,image/gif";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        alert("背景图片过大，请选择 8MB 以内的图片");
        return;
      }
      try {
        const url = await fileToDataUrl(file);
        localStorage.setItem(BG_KEY, url);
        setBg(url);
      } catch {
        alert("背景保存失败，请换一张图片试试");
      }
    };
    input.click();
  }, []);

  return { bg, choose };
}

const HEADER_BG_KEY = "me_hub_header_bg";

/** 顶部资料区封面：本地选图，压缩后存 localStorage（me_hub_header_bg），与整页背景分开。 */
export function useMeHubHeaderCover() {
  const [headerBg, setHeaderBg] = useState<string>("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(HEADER_BG_KEY);
      if (saved) setHeaderBg(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const chooseHeader = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp,image/gif";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        alert("封面图片过大，请选择 8MB 以内的图片");
        return;
      }
      try {
        const url = await fileToDataUrl(file);
        localStorage.setItem(HEADER_BG_KEY, url);
        setHeaderBg(url);
      } catch {
        alert("封面保存失败，请换一张图片试试");
      }
    };
    input.click();
  }, []);

  return { headerBg, chooseHeader };
}

export default function MeHubBackground({
  image,
  children,
}: {
  image: string;
  children: ReactNode;
}) {
  return (
    <div className="mehub-root">
      {image && (
        <div className="mehub-bg-image" style={{ backgroundImage: `url(${image})` }} />
      )}
      <div className="mehub-overlay" />
      <div className="mehub-foreground">{children}</div>
    </div>
  );
}
