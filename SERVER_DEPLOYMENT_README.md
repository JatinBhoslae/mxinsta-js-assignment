# MXInsta Server Deployment Guide

Target: **JS1** (`157.173.116.125`), Ubuntu 24.04, Node 22, PostgreSQL 16.1, aaPanel, Nginx, PM2.

## 1. Database (already done)

The `mxinsta` database and user exist on JS1. The schema has been applied:

```sh
# On JS1:
/www/server/pgsql/bin/psql -U postgres -d mxinsta -f /tmp/mxinsta_schema.sql
```

Schema file: `db/schema.sql` (55 tables, 23 functions, 55 triggers, seed data).

## 2. Deploy backend

```sh
# On JS1:
mkdir -p /www/wwwroot/mxinsta
cd /www/wwwroot/mxinsta

# Copy server code (via scp or git)
# ... copy server/ directory ...

cd server
cp .env.example .env
# Edit .env: set JWT_SECRET, SIGNED_URL_SECRET, DB_PASSWORD, etc.
npm install --omit=dev
npm run build

# Start with PM2
pm2 start dist/index.js --name MXInsta_API
pm2 save
```

## 3. Deploy frontend

```sh
# On local machine:
VITE_API_URL=https://mxinsta.mimeld.com npm run build

# Copy dist/ to JS1:
scp -r dist/ root@JS1:/www/wwwroot/mxinsta/web/
```

## 4. Nginx vhost

```nginx
server {
    listen 80;
    server_name mxinsta.mimeld.com;

    # Frontend (static)
    root /www/wwwroot/mxinsta/web/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # API proxy
    location /api/ {
        proxy_pass http://127.0.0.1:4000/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # WebSocket
    location /realtime {
        proxy_pass http://127.0.0.1:4000/realtime;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }

    # Storage (served by backend)
    location /storage/ {
        proxy_pass http://127.0.0.1:4000/storage/;
        proxy_set_header Host $host;
    }
}
```

## 5. SSL (Let's Encrypt)

```sh
# Via aaPanel or certbot:
certbot --nginx -d mxinsta.mimeld.com
```

## 6. Create demo accounts

```sh
curl -X POST https://mxinsta.mimeld.com/admin/demo-accounts \
  -H "Authorization: Bearer <admin-token>" \
  -H "Content-Type: application/json"
```

Or via the admin UI after logging in as admin@mxinsta.com / admin123.

## PM2 processes

| Name         | Command              | Port |
|--------------|----------------------|------|
| MXInsta_API  | node dist/index.js   | 4000 |

The frontend is served as static files by Nginx (no PM2 process needed).
