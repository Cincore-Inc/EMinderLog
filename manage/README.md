# EMinderLog Manage

Fastify + TypeScript implementation of the management API.

Implemented:

- `POST /auth/login`
- `POST /auth/getUser`
- `GET /`
- `POST /user/get`, `/user/add`, `/user/edit`, `/user/delete`, `/user/getlistpage`
- `POST /project/get`, `/project/add`, `/project/edit`, `/project/delete`, `/project/getlist`, `/project/getMyList`
- `POST /global/getSetting`, `/global/saveSetting`, `/global/getStat`
- `POST /apikey/get`, `/apikey/add`, `/apikey/edit`, `/apikey/delete`, `/apikey/list`

## Run

```bash
npm install
npm run dev
```

## Environment

- `PORT`: HTTP port, default `8080`
- `MYSQL_URL`: default `mysql://root:change-me@localhost:3306/analytics`
- `MYSQL_USERNAME`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`: optional overrides
- `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DATABASE`
- `TOKEN_SECRET`: default `change-me`
- `TOKEN_EXPIRE_MINUTES`: default `300`
- `MANAGE_DRY_RUN`: skip MySQL mutations/queries where possible and return empty data
- `MANAGE_DISABLE_REDIS`: skip Redis writes and reads
