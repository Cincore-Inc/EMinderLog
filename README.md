# EMinderLog

私有化部署的用户行为分析平台，包含数据接收、实时处理、分析 API、管理后台和初始化脚本。

## Data Flow

整体链路是：`init` 准备数据库结构和统计脚本，`manage` 维护项目/API Key/全局配置并同步到 Redis，`receiver` 接收埋点日志，`processing` 消费并清洗日志后写入 ClickHouse，`api` 再从 ClickHouse 查询统计结果供前端展示。

`receiver` 有一个简化模式：开启 `RECEIVER_ENABLE_SIMPLE_VERSION=true` 时会跳过 Kafka，直接解析日志并写入 ClickHouse；关闭后会把日志写入 Kafka，由 `processing` 继续处理。

## Modules

- `api`: 统计分析查询服务。Fastify + TypeScript，提供 `/health`、`/profile`、可选 `/query`，以及流量、访客、地域、渠道、设备、系统、搜索词、来源网站、受访页面、用户忠诚度、崩溃分析和 CSV 导出接口。
- `init`: 初始化和统计脚本 CLI。SQL 资源位于 `init/scripts` 和 `init/scripts_init`，支持 ClickHouse 初始化、MySQL 初始化、单个统计脚本、全量统计脚本和 dry-run 渲染。
- `manage`: 管理后台 API。覆盖健康检查、首页重定向、登录/当前用户、用户管理、修改密码、项目管理、全局配置、全局统计和 API Key 管理；保留 MySQL 表结构与 Redis key。
- `processing`: 实时日志处理 worker。使用 KafkaJS 消费 `timestamp,project,token,crc,gzip,clientIp,<json>` 格式日志，解析后批量写入 ClickHouse `log_analysis`；写入成功后再提交 offset，语义是 at-least-once。
- `receiver`: 埋点日志接收服务。保持 `/api/gp` 入口兼容，处理 Base64/Gzip、客户端 IP、User-Agent、项目配置过滤等；简化模式直写 ClickHouse，非简化模式写 Kafka。
- `ui`: 前端管理台。Vue + Element UI 实现的数据分析和系统管理界面，调用 `api` 与 `manage` 两类后端接口。

## Stack

- Runtime: Node.js, TypeScript
- API: Fastify, ClickHouse JS
- Manage: Fastify, mysql2, Redis, JWT
- Receiver: Fastify, ClickHouse JS, KafkaJS, Redis
- Init: ClickHouse JS, mysql2
- Processing: KafkaJS, ClickHouse JS, Redis
- Frontend: Vue, Element UI, ECharts
- Storage: ClickHouse, MySQL, Redis, Kafka

## Local Run

先分别安装依赖并构建：

```bash
cd api && npm ci && npm run build
cd ../manage && npm ci && npm run build
cd ../receiver && npm ci && npm run build
cd ../processing && npm ci && npm run build
cd ../init && npm ci && npm run build
cd ../ui && npm ci && npm run build
```

启动 API：

```bash
cd api
PORT=8081 npm start
```

启动管理端 API：

```bash
cd manage
PORT=8082 npm start
```

启动日志接收服务：

```bash
cd receiver
PORT=8083 RECEIVER_ENABLE_SIMPLE_VERSION=false npm start
```

启动实时处理 worker：

```bash
cd processing
npm start
```

执行初始化脚本：

```bash
cd init
npm start -- init-clickhouse
npm start -- init-mysql
npm start -- run-all
```

启动前端开发服务：

```bash
cd ui
npm run dev
```

## Dry-run Smoke

本地只验证服务能跑起来，不连接外部 ClickHouse/MySQL/Redis/Kafka：

```bash
cd api
PORT=18082 API_DRY_RUN=true API_ENABLE_QUERY_ENDPOINT=true npm start
```

```bash
cd manage
PORT=18083 MANAGE_DRY_RUN=true MANAGE_DISABLE_REDIS=true npm start
```

```bash
cd receiver
PORT=18080 RECEIVER_DRY_RUN=true RECEIVER_DISABLE_REDIS=true RECEIVER_ENABLE_SIMPLE_VERSION=true npm start
```

```bash
cd processing
PROCESSING_DRY_RUN=true PROCESSING_DISABLE_KAFKA=true PROCESSING_DISABLE_REDIS=true npm start
```

```bash
cd init
INIT_DRY_RUN=true npm start -- run-all
```

## Docker Build

各模块 Dockerfile 都以模块目录作为 build context：

```bash
docker build -t eminderlog-api ./api
docker build -t eminderlog-init ./init
docker build -t eminderlog-manage ./manage
docker build -t eminderlog-processing ./processing
docker build -t eminderlog-receiver ./receiver
docker build -t eminderlog-ui ./ui
```

## Docker Run

```bash
docker run --rm -p 8081:8080 eminderlog-api
docker run --rm -p 8082:8080 eminderlog-manage
docker run --rm -p 8083:8080 eminderlog-receiver
docker run --rm eminderlog-processing
docker run --rm eminderlog-init
docker run --rm -p 8080:80 eminderlog-ui
```

## Tracking Integration

其他业务项目接入埋点见 [docs/tracking-integration.md](docs/tracking-integration.md)。浏览器 SDK 文件在 [sdk/browser/eminderlog.js](sdk/browser/eminderlog.js)。

## License

This project is based on the AGPL-3.0 licensed ClkLog community edition and remains licensed under AGPL-3.0. Commercial use is allowed only under the terms of AGPL-3.0 unless you have a separate commercial license from the original right holder.

Keep `LICENSE` and `NOTICE` with any source or binary distribution. If you modify and run this software as a network service, AGPL-3.0 requires offering the corresponding source code to users of that service.
