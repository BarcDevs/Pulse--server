# Starts a command without opening a console window (Windows Task Scheduler, run with pythonw.exe).
# Usage: pythonw.exe run-hidden.pyw <program> [args...]
# Unlike a hook launcher it needs no stdin. Exits with the command's exit code.
import subprocess
import sys

CREATE_NO_WINDOW = 0x08000000

if len(sys.argv) < 2:
    sys.exit(2)
sys.exit(subprocess.run(sys.argv[1:], stdin=subprocess.DEVNULL, creationflags=CREATE_NO_WINDOW).returncode)
