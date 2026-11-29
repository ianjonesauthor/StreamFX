cd /c/Users/uniia/Desktop/"StreamFX Live"

echo "Stopping existing StreamFX server..."

PID=$(netstat -ano | grep ":3000 " | grep LISTENING | awk '{print $5}' | sort -u)

if [ -n "$PID" ]; then
    for P in $PID; do
        taskkill //F //PID "$P" 2>/dev/null
    done
    sleep 2
fi

echo "Starting StreamFX Live..."

node server.js