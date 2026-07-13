# processing

TypeScript worker for realtime log processing. It uses `kafkajs` to consume Kafka logs, parses them into `log_analysis` rows, then writes through the ClickHouse HTTP client.

## 运行

```bash
npm ci
npm run build
npm start
```

本机验证可不依赖 Kafka、Redis、ClickHouse：

```bash
PROCESSING_DRY_RUN=true PROCESSING_DISABLE_KAFKA=true PROCESSING_DISABLE_REDIS=true npm start
```

## 配置

- `KAFKA_BOOTSTRAP_SERVERS`: Kafka brokers，默认 `localhost:9092`
- `KAFKA_TOPIC`: 消费 topic，默认 `eminderlog`
- `KAFKA_GROUP_ID`: 消费组，默认 `eminderlog-group`
- `CLICKHOUSE_URL`: ClickHouse HTTP 地址或 JDBC 地址，默认 `jdbc:clickhouse://localhost:8123/default`
- `CLICKHOUSE_DATABASE`, `CLICKHOUSE_USERNAME`, `CLICKHOUSE_PASSWORD`
- `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DATABASE`
- `PROCESSING_DRY_RUN=true`: 只解析和统计，不写 ClickHouse
- `PROCESSING_DISABLE_KAFKA=true`: 不连接 Kafka，便于本地启动验证
- `PROCESSING_DISABLE_REDIS=true`: 不读取 Redis 项目配置和 IP 地域缓存
- `PROCESSING_PROJECT_SETTING_FILE=/path/to/project-setting.json`: 从 UTF-8 JSON 文件加载项目配置
- `PROCESSING_SAMPLE_MESSAGE='...'`: 启动时处理一条 Kafka 格式样例

## 兼容范围

兼容既有 Kafka 消息前缀：`timestamp,project,token,crc,gzip,clientIp,<json>`。这版保留 Kafka -> 解析 -> ClickHouse 的主链路，并禁用 Kafka 自动提交：只有批次解析和 ClickHouse 写入成功后才提交 offset。当前语义是 at-least-once；如果写入成功但提交 offset 前进程退出，可能重复写入。要达到接近 exactly-once，需要把 `log_analysis` 改成带幂等键的去重表，或增加外部 offset/批次事务表。
