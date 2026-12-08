"use client";

/**
 * 头像：选图 → 裁剪 → 压缩，一步到位。
 *
 * 为什么不用现成的裁剪库：只为一张正方形头像装几百 KB 依赖不划算，
 * 而且各库在手机上拖拽的手感都不一样。这里自己搭一个全屏浮层，
 * 拖动图片 + 滑杆缩放，确认后用 canvas 输出 400×400 的 webp。
 *
 * 用户取消或没选图时 resolve(null)，调用方按「没选」处理就行。
 */

const OUT_QUALITY = 0.85;

export function pickAndCropAvatar(outSize = 400): Promise<Blob | null> {
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/jpeg,image/png,image/webp,image/gif,image/*";
        input.style.display = "none";
        document.body.appendChild(input);

        let settled = false;
        const done = (blob: Blob | null) => {
            if (settled) return;
            settled = true;
            input.remove();
            resolve(blob);
        };

        input.onchange = () => {
            const file = input.files?.[0];
            if (!file) {
                done(null);
                return;
            }
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                // blob URL 要等裁剪结束再回收——提前 revoke 的话，
                // 浮层里那张 <img> 会加载不出来，变成一片黑。
                openCropper(img, outSize, (blob) => {
                    URL.revokeObjectURL(url);
                    done(blob);
                });
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                done(null);
            };
            img.src = url;
        };

        // 点「取消」时 input 不触发 change，靠窗口重新获得焦点兜底，
        // 不然这个 Promise 会一直挂着，调用方的 loading 状态永远转圈。
        const onFocus = () => {
            window.removeEventListener("focus", onFocus);
            window.setTimeout(() => {
                if (!settled && !input.files?.length) done(null);
            }, 600);
        };
        window.addEventListener("focus", onFocus);

        input.click();
    });
}

function openCropper(
    img: HTMLImageElement,
    outSize: number,
    done: (blob: Blob | null) => void
) {
    const BOX = Math.round(Math.min(window.innerWidth * 0.86, window.innerHeight * 0.5));
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;

    // 铺满裁剪框所需的最小缩放
    const minScale = Math.max(BOX / iw, BOX / ih);
    const maxScale = minScale * 4;
    let scale = minScale;
    let x = (BOX - iw * scale) / 2;
    let y = (BOX - ih * scale) / 2;

    const root = document.createElement("div");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "裁剪头像");
    root.style.cssText = [
        "position:fixed", "inset:0", "z-index:99999",
        "background:rgba(0,0,0,0.86)",
        "display:flex", "flex-direction:column",
        "align-items:center", "justify-content:center",
        "gap:18px", "padding:16px",
        "font-family:system-ui,-apple-system,'PingFang SC',sans-serif",
        "touch-action:none",
    ].join(";");

    const stage = document.createElement("div");
    stage.style.cssText = [
        `width:${BOX}px`, `height:${BOX}px`,
        "position:relative", "overflow:hidden",
        "border-radius:12px", "cursor:grab",
        // 用巨大的外阴影当遮罩，比铺四个 div 省事
        "box-shadow:0 0 0 9999px rgba(0,0,0,0.55)",
        "outline:2px solid rgba(255,255,255,0.9)", "outline-offset:0",
        "background:#111",
    ].join(";");

    const pic = document.createElement("img");
    pic.src = img.src;
    pic.alt = "";
    pic.draggable = false;
    pic.style.cssText = [
        "position:absolute", "left:0", "top:0",
        "user-select:none", "-webkit-user-drag:none",
        "max-width:none", "pointer-events:none",
    ].join(";");

    stage.appendChild(pic);

    const clamp = () => {
        const w = iw * scale;
        const h = ih * scale;
        x = Math.min(0, Math.max(BOX - w, x));
        y = Math.min(0, Math.max(BOX - h, y));
    };

    const render = () => {
        clamp();
        pic.style.width = `${iw * scale}px`;
        pic.style.height = `${ih * scale}px`;
        pic.style.transform = `translate(${x}px, ${y}px)`;
    };

    // ---- 拖动 ----
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originX = 0;
    let originY = 0;

    const onDown = (e: PointerEvent) => {
        dragging = true;
        startX = e.clientX;
        startY = e.clientY;
        originX = x;
        originY = y;
        stage.style.cursor = "grabbing";
        stage.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
        if (!dragging) return;
        x = originX + (e.clientX - startX);
        y = originY + (e.clientY - startY);
        render();
    };
    const onUp = (e: PointerEvent) => {
        dragging = false;
        stage.style.cursor = "grab";
        try {
            stage.releasePointerCapture(e.pointerId);
        } catch {
            /* 已经释放了就算了 */
        }
    };

    stage.addEventListener("pointerdown", onDown);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerup", onUp);
    stage.addEventListener("pointercancel", onUp);

    // ---- 缩放 ----
    const zoom = document.createElement("input");
    zoom.type = "range";
    zoom.min = "0";
    zoom.max = "1000";
    zoom.value = "0";
    zoom.setAttribute("aria-label", "缩放");
    zoom.style.cssText = "width:min(320px,80vw);accent-color:#34d399;";

    zoom.addEventListener("input", () => {
        const t = Number(zoom.value) / 1000;
        const next = minScale + (maxScale - minScale) * t;
        // 以裁剪框中心为锚点缩放，不然图会往左上角跑
        const px = (BOX / 2 - x) / scale;
        const py = (BOX / 2 - y) / scale;
        scale = next;
        x = BOX / 2 - px * scale;
        y = BOX / 2 - py * scale;
        render();
    });

    // ---- 按钮 ----
    const bar = document.createElement("div");
    bar.style.cssText = "display:flex;gap:12px;align-items:center;";

    const mkBtn = (text: string, primary: boolean) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = text;
        b.style.cssText = [
            "padding:10px 26px", "border-radius:999px", "font-size:15px",
            "border:none", "cursor:pointer", "font-weight:600",
            primary ? "background:#34d399;color:#052e21" : "background:rgba(255,255,255,0.14);color:#fff",
        ].join(";");
        return b;
    };

    const cancelBtn = mkBtn("取消", false);
    const okBtn = mkBtn("用这张", true);

    const close = () => {
        stage.removeEventListener("pointerdown", onDown);
        stage.removeEventListener("pointermove", onMove);
        stage.removeEventListener("pointerup", onUp);
        stage.removeEventListener("pointercancel", onUp);
        root.remove();
    };

    cancelBtn.onclick = () => {
        close();
        done(null);
    };

    okBtn.onclick = () => {
        const srcSize = BOX / scale;
        const srcX = Math.max(0, -x / scale);
        const srcY = Math.max(0, -y / scale);

        const canvas = document.createElement("canvas");
        canvas.width = outSize;
        canvas.height = outSize;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            close();
            done(null);
            return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, outSize, outSize);

        // 优先 webp（体积小一半）；个别老浏览器不认 webp 时 toBlob 会回 null，
        // 这时候退回 jpeg，总比让用户以为「点了没反应」强。
        canvas.toBlob(
            (blob) => {
                if (blob) {
                    close();
                    done(blob);
                    return;
                }
                canvas.toBlob(
                    (fallback) => {
                        close();
                        done(fallback);
                    },
                    "image/jpeg",
                    OUT_QUALITY
                );
            },
            "image/webp",
            OUT_QUALITY
        );
    };

    const hint = document.createElement("div");
    hint.textContent = "拖动调整位置 · 滑杆缩放";
    hint.style.cssText = "color:rgba(255,255,255,0.6);font-size:13px;";

    bar.appendChild(cancelBtn);
    bar.appendChild(okBtn);

    root.appendChild(stage);
    root.appendChild(hint);
    root.appendChild(zoom);
    root.appendChild(bar);
    document.body.appendChild(root);

    render();
}
