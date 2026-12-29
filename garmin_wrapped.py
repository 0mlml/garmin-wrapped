"""Run this file to start Garmin Wrapped:  python3 garmin_wrapped.py"""

import sys

# Keep this file's syntax ancient so old Pythons reach the message below.
if sys.version_info < (3, 9):
    sys.exit("Garmin Wrapped needs Python 3.9 or newer. You have %d.%d.\n"
             "Get a current version from https://www.python.org/downloads/"
             % sys.version_info[:2])

from garmin_wrapped_app.cli import main

if __name__ == "__main__":
    sys.exit(main())
