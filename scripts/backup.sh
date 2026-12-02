#!/usr/bin/env bash
# 每日备份：SQLite 在线快照 + 附件目录，保留 30 天。
# crontab（root 或 medical 用户）：  17 3 * * * /opt/health-os/scripts/backup.sh
set -euo pipefail
DATA="${MEDICAL_DATA_DIR:-/var/lib/health-os}"
DEST="${MEDICAL_BACKUP_DIR:-/var/backups/health-os}"
STAMP="$(date +%Y%m%d-%H%M)"
umask 077; mkdir -p "$DEST"
python3 - "$DATA/medical.db" "$DEST/medical-$STAMP.db" <<'PY'
import sqlite3, sys
src = sqlite3.connect(sys.argv[1]); dst = sqlite3.connect(sys.argv[2]); src.backup(dst); dst.close()
PY
tar -C "$DATA" -czf "$DEST/files-$STAMP.tgz" files
find "$DEST" -type f -mtime +30 -delete
echo "backup ok: $DEST/*-$STAMP.*"
