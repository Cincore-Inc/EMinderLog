# EMinderLog UI

Frontend management console for EMinderLog.

## Development

```bash
npm install
npm run dev
```

Configure local API proxies in `vue.config.js`:

- `/DEV-API` -> API service
- `/DEV-API-MANAGE` -> manage service

Production endpoints are configured in `public/config.js` before or after `npm run build`.
