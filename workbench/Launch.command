#!/bin/zsh
if /bin/launchctl print "gui/$(/usr/bin/id -u)/local.astra.workbench" >/dev/null 2>&1; then
  exec /usr/bin/open -b com.t3tools.t3code
fi
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
exec node start.mjs
