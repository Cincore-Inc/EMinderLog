# EMinderLog Init

TypeScript CLI for database initialization and scheduled statistics SQL. SQL resources live in `init/scripts` and `init/scripts_init`.

## Commands

```bash
npm install
npm run build
npm start -- init-clickhouse
npm start -- run-script flow_trend_bydate
npm start -- run-all
npm start -- init-mysql
npm start -- render-script init
```

## Environment

- `INIT_RESOURCE_PATH`: directory containing `scripts/` and `scripts_init/`, default this `init` directory
- `ANALYTICS_LOG_DB`: ClickHouse database name, default `analytics`
- `INIT_EVENT_SESSION_ACROSS_DAY`: default `2`
- `INIT_DRY_RUN`: `true` prints SQL instead of executing it
- `CLICKHOUSE_URL`: `http://localhost:8123` or `jdbc:clickhouse://localhost:8123/default`
- `CLICKHOUSE_DATABASE`: default comes from `CLICKHOUSE_URL` or `default`
- `CLICKHOUSE_USERNAME`: default `default`
- `CLICKHOUSE_PASSWORD`: default empty
- `MYSQL_URL`: default `mysql://root:change-me@localhost:3306/analytics`
- `MYSQL_USERNAME`: overrides username in `MYSQL_URL`
- `MYSQL_PASSWORD`: overrides password in `MYSQL_URL`
- `MYSQL_DATABASE`: overrides database in `MYSQL_URL`
