#!/bin/bash
# KuroCat 每天换一只狗：按星期几从「狗狗名单.txt」里挑一只，通过 KuroCat 本机接口切换。
# 用法：换狗.sh          按今天星期几换
#       换狗.sh 3        直接换成周三那只（试看用）
DIR="$(cd "$(dirname "$0")" && pwd)"
LIST="$DIR/狗狗名单.txt"
LOG="$DIR/换狗记录.log"
DAY="${1:-$(date +%u)}"   # 1=周一 … 7=周日

LINE=$(grep -E "^${DAY}[[:space:]]" "$LIST" | head -1)
ID=$(echo "$LINE" | awk '{print $2}')
MODE=$(echo "$LINE" | awk '{print $3}')
if [ -z "$ID" ] || [ "$ID" = "待填" ]; then
  echo "$(date '+%F %T') 周${DAY} 没有填狗狗，跳过" >> "$LOG"; exit 0
fi

BODY="{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"update_settings\",\"arguments\":{\"catBreed\":\"$ID\",\"renderMode\":\"$MODE\"}}}"
# 刚开机时 KuroCat 可能还没启动，最多等 10 分钟
for i in $(seq 1 20); do
  OUT=$(/usr/bin/curl -s -m 5 -X POST http://127.0.0.1:27420/mcp \
        -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
        -d "$BODY" 2>&1)
  if [ $? -eq 0 ] && [ -n "$OUT" ] && ! echo "$OUT" | grep -q '"isError":true'; then
    echo "$(date '+%F %T') 周${DAY} → $ID ($MODE) 成功" >> "$LOG"; exit 0
  fi
  sleep 30
done
echo "$(date '+%F %T') 周${DAY} → $ID 失败：$OUT" >> "$LOG"; exit 1
