import pathlib, sys
from alpha_ai import ai_heal
if __name__ == '__main__':
    rep = pathlib.Path('watchdog_report.txt').read_text() if pathlib.Path('watchdog_report.txt').exists() else ''
    sys.exit(0 if ai_heal(rep) else 1)
