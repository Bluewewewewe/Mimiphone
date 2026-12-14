import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUCKET = "public-uploads";
const MAX_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
// kind -> 存储目录
const KINDS = ["avatar", "product", "contact", "post", "poster"];

/**
 * 上传前统一压一遍。
 *
 * 头像在页面上只显示 40–100px，存 400px 已经是 4 倍冗余，够清楚了；
 * 其他图（商品、联系方式、帖子）按最长边 1600 收，手机上完全够看。
 * 统一转 webp——同样画质比 jpg 小 30%，比 png 小一个数量级。
 *
 * GIF 跳过：sharp 会把动图压成静态帧，头像和帖子图里偶尔有动图，
 * 压了反而变成事故。原样存。
 */
const PRESETS: Record<string, { width: number; height?: number; quality: number }> = {
  avatar: { width: 400, height: 400, quality: 82 },
  product: { width: 1600, quality: 80 },
  contact: { width: 1600, quality: 80 },
  post: { width: 1600, quality: 80 },
  // 任务海报里的照片会全宽展示，按 1600 收也够清晰
  poster: { width: 1600, quality: 82 },
};

async function compress(
  buffer: Buffer,
  kind: string,
  mime: string
): Promise<{ buffer: Buffer; mime: string; ext: string } | null> {
  if (mime === "image/gif") return null; // 动图不碰
  const preset = PRESETS[kind];
  if (!preset) return null;
  try {
    let pipe = sharp(buffer, { failOn: "none" }).rotate(); // rotate() 按 EXIF 摆正，不然手机竖拍的图会躺倒
    pipe = preset.height
      ? pipe.resize(preset.width, preset.height, { fit: "cover", position: "centre" })
      : pipe.resize({ width: preset.width, height: preset.width, fit: "inside", withoutEnlargement: true });
    const out = await pipe.webp({ quality: preset.quality, effort: 4 }).toBuffer();
    // 压完反而更大（小图/已高度优化）就保留原图
    if (out.length >= buffer.length) return null;
    return { buffer: out, mime: "image/webp", ext: "webp" };
  } catch (e) {
    // 压缩只是优化，失败了也得让人传上去
    console.error("图片压缩失败，按原图上传:", e);
    return null;
  }
}

// 确保 bucket 存在且公开；重复创建会报错，忽略即可
async function ensureBucket(supabase: ReturnType<typeof getSupabaseClient>) {
  const { data } = await supabase.storage.getBucket(BUCKET);
  if (data) return;
  await supabase.storage.createBucket(BUCKET, { public: true });
}

export async function POST(request: NextRequest) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "请求格式错误，需要 multipart/form-data" }, { status: 400 });
  }

  // 兼容两种鉴权：form 字段 token（个人主页）或 Authorization: Bearer（小作坊）
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const formToken = form.get("token") || form.get("authToken");
  const tokenStr = (typeof formToken === "string" && formToken) || bearer;
  // kind 缺省时按商品图处理（小作坊旧前端不传 kind）
  const rawKind = form.get("kind");
  const kind = rawKind ? String(rawKind) : "product";
  const file = form.get("file");

  if (!KINDS.includes(kind)) {
    return NextResponse.json({ error: `不支持的图片类型：${kind}` }, { status: 400 });
  }

  let user;
  try {
    user = await requireAuth(tokenStr);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "未登录或登录已过期" },
      { status: 401 }
    );
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "缺少文件" }, { status: 400 });
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: "图片不能超过 5MB" }, { status: 400 });
  }
  const ext = ALLOWED[file.type];
  if (!ext) {
    return NextResponse.json(
      { error: "只支持 JPG / PNG / WebP / GIF 格式" },
      { status: 400 }
    );
  }

  const supabase = getSupabaseClient();
  await ensureBucket(supabase);

  const original = Buffer.from(await file.arrayBuffer());
  const packed = await compress(original, kind, file.type);
  const body = packed ? packed.buffer : original;
  const contentType = packed ? packed.mime : file.type;
  const finalExt = packed ? packed.ext : ext;

  // 路径：{kind}/{userId}/{时间戳随机}.{ext}
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${kind}/${user.id}/${Date.now()}_${rand}.${finalExt}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, body, { contentType, upsert: false });

  if (error) {
    console.error("上传失败:", error);
    return NextResponse.json({ error: "上传失败：" + error.message }, { status: 500 });
  }

  const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return NextResponse.json({
    success: true,
    url: pub.publicUrl,
    path,
    // 给前端一个提示，方便在控制台确认压缩有没有生效
    size: body.length,
    originalSize: original.length,
  });
}
