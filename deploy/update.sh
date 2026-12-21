#!/usr/bin/env bash
set -euo pipefail

cd /var/www/09pay
git pull origin main
npm ci
npm run build
pm2 reload 09pay || pm2 start server.js --name 09pay
pm2 save
echo "09Pay updated and restarted successfully."
