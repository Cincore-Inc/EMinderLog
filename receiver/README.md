# EMinderLog Receiver

Fastify + TypeScript implementation of the log receiver service. It keeps the existing `/api/gp` endpoint and can run in either direct ClickHouse mode or Kafka mode.

## Run

```bash
npm install
npm run dev
```

## Environment

- `PORT`: HTTP port, default `8080`
- `RECEIVER_ENABLE_SIMPLE_VERSION`: `true` writes directly to ClickHouse, `false` writes to Kafka
- `RECEIVER_DRY_RUN`: `true` parses requests but skips ClickHouse/Kafka writes, default `false`
- `RECEIVER_DISABLE_REDIS`: `true` skips Redis project and region cache, default `false`
- `CLICKHOUSE_URL`: `http://localhost:8123` or existing `jdbc:clickhouse://localhost:8123/default`
- `CLICKHOUSE_DATABASE`: default `default`
- `CLICKHOUSE_USERNAME`: default `default`
- `CLICKHOUSE_PASSWORD`: default empty
- `REDIS_HOST`: default `localhost`
- `REDIS_PORT`: default `6379`
- `REDIS_PASSWORD`: default empty
- `REDIS_DATABASE`: default `0`
- `KAFKA_BOOTSTRAP_SERVERS`: default `localhost:9092`
- `KAFKA_TOPIC`: default `eminderlog`
