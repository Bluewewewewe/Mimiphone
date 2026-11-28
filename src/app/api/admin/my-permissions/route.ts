import { NextRequest } from "next/server";
import { requireAdminRequest, loadUserPermissions } from "@/lib/auth";

/**
 * 当前登录管理员自己的权限列表。
 * 只要求「是管理员」，不要求某一项具体权限 —— 前端用它决定
 * 哪些后台入口该露出来（例如有 schedule_manage 才显示「排课」按钮）。
 * 真正的写操作仍然由各接口自己二次校验。
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireAdminRequest(request);
    const permissions = Array.from(await loadUserPermissions(user));
    return Response.json({
      success: true,
      data: {
        permissions,
        role: user.role,
        username: user.username,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "鉴权失败";
    return Response.json({ success: false, error: message }, { status: 401 });
  }
}
