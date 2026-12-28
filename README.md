# MXInsta

A social media app — feed, reels, stories, DMs, live streaming, shop, monetization, and an admin console.

## Stack

- **Frontend**: Vite + React 18 + TypeScript + Tailwind + shadcn/ui + React Router + TanStack Query
- **Mobile**: Capacitor (Android)
- **Backend**: Node + Express + JWT auth + PostgreSQL + WebSocket realtime + disk storage
- **Database**: PostgreSQL (one DB `mxinsta`, role `mxinsta`)

## Project layout

```
.
├── src/                  # React frontend
│   ├── components/        # UI components (feed, layout, admin, monetization, live, ads, promotions)
│   ├── contexts/          # AuthContext, ThemeContext
│   ├── hooks/             # Data hooks (useProfile, useFollows, useMessages, useLive, useWallet, useAdmin, ...)
│   ├── pages/             # Route pages (Auth, Feed, Profile, Create, Messages, Wallet, Monetization, Settings, Admin)
│   ├── lib/               # utils, storageMedia
│   ├── integrations/      # MXInsta API client
│   ├── native/            # Capacitor-specific UI (onboarding)
│   └── types/             # shared types
├── server/                # Custom Node backend (Express + WS)
├── db/                    # Schema SQL + migrations
├── android/               # Capacitor Android project
├── scripts/               # Asset generation helpers
└── docs/                  # Reference docs
```

## Development

```sh
npm install --legacy-peer-deps
npm run dev          # frontend on :8080
# in another terminal:
cd server && npm install && npm run dev   # backend on :4000
```

## Build

```sh
npm run build       # frontend -> dist/
cd server && npm run build   # backend -> dist/
```

## Mobile (Android)

```sh
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
# APK at android/app/build/outputs/apk/debug/app-debug.apk
```

## Deploy

See `SERVER_DEPLOYMENT_README.md` (JS1 = production at 157.173.116.125).
# mxinsta-js-assignment
