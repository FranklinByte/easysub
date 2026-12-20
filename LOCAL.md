# 本 fork 与上游的差异

这是 [suyijun8182/easysub](https://github.com/suyijun8182/easysub)（MIT）的 fork，基于上游 `v2.1.4`（`main` 上 `810e57e`）。我们自己维护，不跟随上游升级；需要上游的修复时手动挑选合并。

版本号规则：`上游版本-local.N`，写在 `backend/app/routers/system.py` 的 `APP_VERSION`。

## 改动清单

| 版本 | 改动 |
|---|---|
| 2.1.4-local.1 | 前端整套用 React 重写（`frontend/`），深色仪表盘风格，只保留中文；上游的 Vue 前端已删除（需要对照时看上游仓库，或本仓库 `810e57e` 里的 `frontend/`）。去掉安卓客户端和离线同步（后端的同步接口保留未动）。后端只改了版本号。删除了上游的 GitHub Actions 发布流程（Docker Hub / Linux 安装包 / Release，我们不用）。新增 `scripts/dev-backend.py`、`scripts/dev-seed.py` 方便本地开发。 |

## 本地开发

见 [`frontend/README.md`](frontend/README.md)。

## 构建与部署

镜像用仓库根目录的 `Dockerfile` 构建（先构建前端，再放进 Python 后端镜像），和上游一样是单容器、数据在 `/app/data`：

```bash
docker build -t easysub-local:2.1.4-local.1 .
```

部署时把 compose 里的 `image:` 换成自己构建的标签即可，环境变量与上游相同（`EASYSUB_DB=sqlite`、`JWT_SECRET`、`BACKUP_PASSWORD`、`REQUIRE_ADMIN_APPROVAL` 等，见上游 README）。服务器地址、域名和密钥不要写进这个公开仓库。
