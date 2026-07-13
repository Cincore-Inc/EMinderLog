# EMinderLog API

Fastify + TypeScript implementation of the analytics API.

Implemented now:

- `GET /health`
- `GET /profile`
- Optional `POST /query` for controlled ClickHouse connectivity checks
- Reporting controllers for flow, visitor, area, channel, device, os, searchword, sourcewebsite, visituri, uservisit, appCrashed
- Download endpoints return CSV blobs

## Run

```bash
npm install
npm run dev
```

## Environment

- `PORT`: HTTP port, default `8080`
- `API_PROFILE_PATH`: default `setting/profile.json`
- `API_ENABLE_QUERY_ENDPOINT`: default `false`
- `API_DRY_RUN`: `true` skips ClickHouse execution in `/query`
- `CLICKHOUSE_URL`: `http://localhost:8123` or `jdbc:clickhouse://localhost:8123/default`
- `CLICKHOUSE_DATABASE`: default comes from `CLICKHOUSE_URL` or `default`
- `CLICKHOUSE_USERNAME`: default `default`
- `CLICKHOUSE_PASSWORD`: default empty
