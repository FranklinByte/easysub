import asyncio
import mimetypes
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from app import bootstrap, database
from app.config import APP_NAME, settings
from app.routers import (
    admin,
    keep_rules,
    keeps,
    renewals,
    shares,
    auth,
    backup,
    bundles,
    calendar,
    categories,
    currencies,
    dashboard,
    icons,
    integrations,
    logs,
    notifications,
    payment_methods,
    reports,
    setup,
    subscriptions,
    system,
    sync,
    users,
)
from app.services import scheduler
from app.routers.system import APP_VERSION


@asynccontextmanager
async def lifespan(app: FastAPI):
    bootstrap.auto_configure()
    # 若磁盘上已有数据库配置，则尝试初始化；否则进入安装向导模式。
    # 宿主机/容器异常重启时，app 常比 MySQL 先起来——这里做多次重试，
    # 避免因 MySQL 尚未就绪而一次性失败、掉进「需要重新配置数据库」的状态。
    if bootstrap.config_exists():
        attempts = 10
        for i in range(1, attempts + 1):
            if database.connect_from_saved_config(force=True):
                print("[startup] 数据库已连接，系统就绪。")
                break
            print(f"[startup] 数据库暂不可用，重试 {i}/{attempts} …")
            if i < attempts:
                await asyncio.sleep(3)
        else:
            # 仍未连上：不阻塞启动，后续请求到达时会自动重连（database.get_db 自愈）
            print("[startup] 数据库多次重试仍不可用，转为按需自动重连（无需重走安装向导）。")
    else:
        print("[startup] 未检测到数据库配置，进入安装向导模式。")
    yield
    scheduler.shutdown_scheduler()


_docs = {} if settings.enable_api_docs else {"docs_url": None, "redoc_url": None, "openapi_url": None}
app = FastAPI(title=f"{APP_NAME} API", version=APP_VERSION, lifespan=lifespan, **_docs)


@app.exception_handler(Exception)
async def _unhandled(request: Request, exc: Exception):
    """未处理异常也以 JSON detail 返回（debug19）。

    默认的 500 是纯文本，前端取不到 detail，只能显示笼统的兜底文案，把真实原因掩盖掉。
    """
    print(f"[error] {request.method} {request.url.path}: {type(exc).__name__}")
    return JSONResponse(status_code=500, content={"detail": "服务器内部错误，请查看服务运行状态后重试"})

if _origins := [o.strip().rstrip("/") for o in settings.cors_origins.split(",") if o.strip()]:
    app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["*"], allow_headers=["*"])

for r in (
    setup.router,
    auth.router,
    users.router,
    categories.router,
    payment_methods.router,
    currencies.router,
    subscriptions.router,
    keeps.router,
    keep_rules.router,
    renewals.router,
    shares.router,
    bundles.router,
    dashboard.router,
    reports.router,
    notifications.router,
    icons.router,
    admin.router,
    logs.router,
    system.router,
    backup.router,
    calendar.router,
    integrations.router,
    sync.router,
):
    app.include_router(r)


@app.get("/api/health")
def health():
    return {"status": "ok", "configured": database.is_configured(), "version": APP_VERSION, "sync_protocol": 1}


# 静态资源（上传的图标）
class IconStaticFiles(StaticFiles):
    async def get_response(self, path, scope):
        try:
            response = await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            response = JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)
        response.headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response


os.makedirs(os.path.join("data", "icons"), exist_ok=True)
app.mount("/static/icons", IconStaticFiles(directory=os.path.join("data", "icons")), name="icons")

mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/javascript", ".js")   # Windows 注册表可能把 .js 写成 text/plain，浏览器会拒绝运行

# 浏览器还拿着旧版首页时，会来要部署后已经不存在的脚本：让它刷新一次拿新首页，否则就是一片空白。
# 30 秒内只刷新一次，避免文件真的缺失时反复刷新。
_STALE_PAGE_JS = """(() => {
  const key = 'easysub.stale-reload'; let last = 0;
  try { last = Number(sessionStorage.getItem(key)) || 0; sessionStorage.setItem(key, String(Date.now())) } catch { last = Date.now() }
  if (Date.now() - last > 30000) location.reload()
  else document.body.insertAdjacentHTML('beforeend', '<p style="font:16px sans-serif;padding:24px">页面文件没有加载完整，请按 Ctrl+F5 强制刷新。</p>')
})();
export default null;
"""


class AssetFiles(StaticFiles):
    """构建产物的文件名带内容哈希：放心长期缓存。"""

    async def get_response(self, path, scope):
        try:
            response = await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            if exc.status_code == 404 and path.endswith(".js"):
                return Response(_STALE_PAGE_JS, media_type="text/javascript", headers={"Cache-Control": "no-store"})
            raise
        if response.status_code in (200, 304):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


# 页面只跑自己的脚本、只连自己的接口，不许被别的网站嵌进去；图标可以是外链图片
PAGE_HEADERS = {
    "Cache-Control": "no-cache",  # 首页必须每次问服务器，否则部署后会引用已经不存在的旧文件
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; "
        "font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    ),
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
}


# 前端构建产物（若存在则托管，实现单服务部署 + SPA history 路由兜底）
_frontend_dist = os.path.join("frontend_dist")
if os.path.isdir(_frontend_dist):
    dist_root = os.path.realpath(_frontend_dist)
    _assets = os.path.join(_frontend_dist, "assets")
    if os.path.isdir(_assets):
        app.mount("/assets", AssetFiles(directory=_assets), name="assets")

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(404, "API endpoint not found")
        candidate = os.path.realpath(os.path.join(dist_root, full_path))
        try:
            contained = os.path.commonpath([dist_root, candidate]) == dist_root
        except ValueError:  # Windows paths on different drives have no common root.
            contained = False
        if contained and os.path.isfile(candidate):
            return FileResponse(candidate, headers=PAGE_HEADERS if candidate.endswith(".html") else {"Cache-Control": "public, max-age=86400"})
        return FileResponse(os.path.join(dist_root, "index.html"), headers=PAGE_HEADERS)
