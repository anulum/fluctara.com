#!/usr/bin/env bash
# Fluctara.com Frontend Deploy — build + FTP upload
# Usage: bash deploy.sh [ftp-host] [ftp-user]
set -euo pipefail

FTP_HOST="${1:-}"
FTP_USER="${2:-}"

echo "=== Fluctara.com Frontend Build ==="

npm run build

echo "Build complete: $(ls -la build/ | wc -l) files"

if [ -z "$FTP_HOST" ]; then
    echo ""
    echo "Build ready in build/. Upload manually via FTP or run:"
    echo "  bash deploy.sh ftp.example.com username"
    exit 0
fi

echo "=== Uploading to $FTP_HOST ==="
echo "Enter FTP password:"

cd build
lftp -e "
mirror --reverse --delete --verbose . /public_html/
quit
" -u "$FTP_USER" "$FTP_HOST"

echo "=== Deploy Complete ==="
echo "Site live at https://fluctara.com"
