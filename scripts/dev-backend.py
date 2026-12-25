"""本地开发用：在 backend/ 目录下启动后端（SQLite，数据放 backend/data/，已被 .gitignore 忽略）。

用法（先在 backend/ 建好虚拟环境并装依赖）：
    backend/.venv/Scripts/python scripts/dev-backend.py      # Windows
    backend/.venv/bin/python scripts/dev-backend.py          # Linux / macOS
前端开发服务器（frontend/，npm run dev）会把 /api 转发到这里的 8842 端口。
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.normpath(os.path.join(HERE, "..", "backend"))

os.chdir(BACKEND)
sys.path.insert(0, BACKEND)
os.environ.setdefault("EASYSUB_DB", "sqlite")
os.environ.setdefault("TZ", "Asia/Shanghai")
os.environ.setdefault("ENABLE_API_DOCS", "true")   # 线上默认关闭接口文档，开发时打开

import uvicorn  # noqa: E402

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="127.0.0.1", port=int(os.environ.get("PORT", "8842")))
