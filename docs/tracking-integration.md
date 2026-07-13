# 埋点接入文档

本文档给其他业务项目接入 EMinderLog 埋点使用。接入方只需要把事件按指定 JSON 格式上报到 `receiver` 的 `/api/gp` 接口。

## 接入前准备

1. 在管理端创建项目，记录项目编码 `projectName` 和返回的 `token`。
2. 确认 `receiver` 服务地址，例如：

```text
https://log.example.com/api/gp
```

3. 如果 `receiver` 开启了 `RECEIVER_REQUIRE_PROJECT_SETTING=true`，项目必须已经同步到 Redis，否则未知项目会上报成功但不入库。

`token` 当前会作为 `project_token` 写入日志，不在 `receiver` 侧做强校验。公网部署时建议把 `receiver` 放在网关后面，增加域名白名单、IP 白名单、限流或签名校验。

## 上报接口

- URL: `/api/gp`
- Method: `POST` 推荐，`GET` 仅用于调试
- Content-Type: `application/x-www-form-urlencoded` 或 `application/json`
- 成功响应: 生产模式通常返回空字符串；dry-run 模式返回 JSON

参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `project` | 是 | 项目编码，对应管理端项目的 `projectName` |
| `token` | 建议 | 项目 token，会写入 `project_token` |
| `data` | 是 | Base64 后的事件 JSON 字符串 |
| `data_list` | 否 | 和 `data` 等价；同时存在时优先使用 `data_list` |
| `gzip` | 否 | `0` 表示未压缩，`1` 表示先 gzip 再 Base64 |
| `crc` | 否 | 透传字段，会写入日志 |

## 事件格式

`data` 解码后可以是单个事件对象，也可以是事件数组。推荐数组格式：

```json
[
  {
    "distinct_id": "user-123",
    "anonymous_id": "anon-abc",
    "type": "track",
    "event": "pageview",
    "time": 1783825145263,
    "_flush_time": 1783825145263,
    "_track_id": "optional-id",
    "identities": {
      "user_key": "user-123",
      "$identity_cookie_id": "cookie-id"
    },
    "lib": {
      "$lib": "js",
      "$lib_method": "code",
      "$lib_version": "1.0.0",
      "$app_version": "1.2.3"
    },
    "properties": {
      "$url": "https://example.com/product/1001?utm_source=ad&q=shoe",
      "$url_path": "/product/1001",
      "$title": "商品详情",
      "$referrer": "https://example.com/",
      "$user_agent": "Mozilla/5.0",
      "$is_first_day": "true",
      "$is_first_time": "false",
      "$event_session_id": "session-001",
      "$screen_height": 1080,
      "$screen_width": 1920,
      "$browser": "Chrome",
      "$browser_version": "126",
      "$os": "macOS",
      "$os_version": "14",
      "$utm_source": "ad",
      "$utm_medium": "cpc",
      "$utm_campaign": "summer"
    }
  }
]
```

关键字段：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `distinct_id` | 是 | 用户 ID 或匿名 ID，不能为空 |
| `anonymous_id` | 建议 | 匿名 ID；为空时会使用 `distinct_id` |
| `event` | 建议 | 事件名，例如 `pageview`、`click`、`app_crashed` |
| `time` | 是 | 事件发生时间，毫秒时间戳 |
| `_flush_time` | 是 | 上报时间，毫秒时间戳；不能比 `time` 晚超过 60 秒 |
| `lib.$lib` | 建议 | 端类型，例如 `js`、`ios`、`android` |
| `properties.$url` | Web 建议 | 完整页面 URL |
| `properties.$url_path` | Web 建议 | 页面路径；为空时 JS 端会从 `$url` 解析 |
| `properties.$title` | Web 建议 | 页面标题 |
| `properties.$user_agent` | 建议 | 客户端 UA；没有时用 HTTP `User-Agent` |
| `properties.$event_session_id` | 建议 | 会话 ID，访问次数、页面路径、留存类统计依赖它 |
| `identities.user_key` | 可选 | 登录用户 ID；存在时 `is_logined=1` |

## 推荐：浏览器 SDK 接入

仓库提供一个无依赖浏览器 SDK：[sdk/browser/eminderlog.js](../sdk/browser/eminderlog.js)。

接入方需要先把 SDK 文件加入业务项目。常见做法有两种：

1. 复制到业务项目静态目录，例如 `public/eminderlog.js`，页面里引用 `/eminderlog.js`。
2. 统一部署到公共静态域名，例如 `https://log.example.com/sdk/eminderlog.js`，所有业务项目引用这个 URL。

业务项目内引用示例：

```html
<script src="/eminderlog.js"></script>
<script>
  EMinderLog.init({
    receiverUrl: "https://log.example.com/api/gp",
    project: "demo",
    token: "PROJECT_TOKEN"
  });
</script>
```

公共静态域名引用示例：

```html
<script src="https://log.example.com/sdk/eminderlog.js"></script>
<script>
  EMinderLog.init({
    receiverUrl: "https://log.example.com/api/gp",
    project: "demo",
    token: "PROJECT_TOKEN"
  });
</script>
```

默认会自动上报：

- `pageview`: 页面首次打开
- `pageview`: SPA `pushState` / `replaceState` / `hashchange` / `popstate` 路由变化
- `app_crashed`: `window.error` 和 `unhandledrejection`
- 标记元素点击：只采集带 `data-eminderlog-event` 的元素

登录后绑定用户：

```js
EMinderLog.identify("user-123");
```

手动上报业务事件：

```js
EMinderLog.track("buy_click", {
  product_id: "1001",
  price: 99
});
```

自动点击埋点：

```html
<button
  data-eminderlog-event="buy_click"
  data-eminderlog-props='{"product_id":"1001"}'
>
  立即购买
</button>
```

SDK 配置项：

| 配置 | 默认值 | 说明 |
| --- | --- | --- |
| `receiverUrl` | 无 | 必填，上报地址 |
| `project` | 无 | 必填，项目编码 |
| `token` | `""` | 项目 token |
| `userId` | `""` | 初始化时绑定登录用户 |
| `autoPageview` | `true` | 自动上报页面访问 |
| `autoRoute` | `true` | 自动监听 SPA 路由变化 |
| `autoError` | `true` | 自动上报 JS 错误 |
| `autoClick` | `true` | 自动采集带 `data-eminderlog-event` 的点击 |
| `sampleRate` | `1` | 采样率，`0.1` 表示 10% |
| `debug` | `false` | 控制台打印上报事件 |
| `enabled` | `true` | 是否启用上报 |

## 原始 Web 接入示例

不使用 SDK 时，可以直接按接口格式上报：

```js
const now = Date.now();
const events = [{
  distinct_id: "user-123",
  anonymous_id: "anon-123",
  type: "track",
  event: "pageview",
  time: now,
  _flush_time: now,
  lib: { $lib: "js", $lib_method: "code", $lib_version: "1.0.0" },
  properties: {
    $url: location.href,
    $url_path: location.pathname,
    $title: document.title,
    $user_agent: navigator.userAgent,
    $event_session_id: "session-001"
  }
});

const bytes = new TextEncoder().encode(JSON.stringify(events));
let binary = "";
for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);

fetch("https://log.example.com/api/gp", {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    project: "demo",
    token: "PROJECT_TOKEN",
    gzip: "0",
    crc: "",
    data: btoa(binary)
  }),
  keepalive: true
});
```

## 服务端项目示例

Node.js:

```js
const events = [
  {
    distinct_id: "user-123",
    anonymous_id: "user-123",
    type: "track",
    event: "server_event",
    time: Date.now(),
    _flush_time: Date.now(),
    lib: { $lib: "node", $lib_method: "server", $lib_version: "1.0.0" },
    properties: {
      $url: "https://api.example.com/order",
      $url_path: "/order",
      $title: "server event",
      $event_session_id: "server-session-001"
    }
  }
];

await fetch("https://log.example.com/api/gp", {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    project: "demo",
    token: "PROJECT_TOKEN",
    gzip: "0",
    crc: "",
    data: Buffer.from(JSON.stringify(events), "utf8").toString("base64")
  })
});
```

curl 调试：

```bash
EVENTS='[{"distinct_id":"u1","anonymous_id":"u1","type":"track","event":"pageview","time":1783825145263,"_flush_time":1783825145263,"lib":{"$lib":"js","$lib_method":"code","$lib_version":"1.0.0"},"properties":{"$url":"https://example.com/","$url_path":"/","$title":"Home","$user_agent":"curl","$event_session_id":"s1"}}]'
DATA=$(printf '%s' "$EVENTS" | base64 | tr -d '\n')

curl -X POST 'https://log.example.com/api/gp' \
  -H 'content-type: application/x-www-form-urlencoded' \
  --data-urlencode "project=demo" \
  --data-urlencode "token=PROJECT_TOKEN" \
  --data-urlencode "gzip=0" \
  --data-urlencode "crc=" \
  --data-urlencode "data=$DATA"
```

## 验证接入

本地 dry-run:

```bash
cd receiver
PORT=18080 RECEIVER_DRY_RUN=true RECEIVER_DISABLE_REDIS=true RECEIVER_ENABLE_SIMPLE_VERSION=true npm start
```

请求 `http://127.0.0.1:18080/api/gp`，成功时会返回：

```json
{
  "ok": true,
  "mode": "clickhouse",
  "dryRun": true,
  "rows": 1
}
```

生产验证：

1. `receiver` 日志没有 `missing project`、`empty payload`、`unknown project`。
2. ClickHouse `log_analysis` 能查到对应 `project_name`、`distinct_id`、`event`。
3. 定时执行 `init` 的统计脚本后，前端统计页能看到趋势、访客、页面等数据。

## 常见问题

- 上报返回 200 但没有数据：检查 `project` 是否为空、`data` 是否能 Base64 解码、`time/_flush_time` 是否是毫秒时间戳。
- dry-run `rows=0`：通常是 `distinct_id` 为空、`time` 无效、`_flush_time - time > 60000`、或被项目过滤规则排除。
- Web 受访页面结构异常：确认 `$url`、`$url_path`、`$title` 和管理端项目的 `rootUrls`、路径规则配置。
- 搜索词为空：在管理端项目或全局配置里设置 `searchwordKey`，例如 `q,keyword,wd`。
- 访问次数类统计偏低：确认每条事件都有稳定的 `$event_session_id`。
- GET 上报失败或丢数据：URL 长度有限，生产请使用 POST。
