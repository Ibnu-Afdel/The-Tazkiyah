# Running Tazkiyah on Replit

## Requirements

- Node.js 22.18 or newer (the project uses the `nodejs-22` Replit module).
- Install dependencies with `npm ci`.

## Start the app

Use the **Start application** workflow, which runs `npm run dev`. Vite serves the Vue app and Cloudflare Worker locally on `0.0.0.0:5000`.

The Cloudflare Vite plugin uses local bindings by default here; it does not require Cloudflare login for the preview. Initialize the local D1 database after installing dependencies, and again when new migrations are added:

```sh
npx wrangler d1 migrations apply the-tazkiyah --local
```

The Quran Foundation, Qaf, push, and admin credentials are optional for basic local use. Do not commit `.dev.vars` or put secrets in source files. The Workers AI binding can still access a remote service during local development; using AI features may incur usage.

## Build

```sh
npm run build
```
