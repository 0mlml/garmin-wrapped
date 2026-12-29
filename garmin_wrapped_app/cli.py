"""Command line: start the local server and open the browser."""

from __future__ import annotations

import argparse
import webbrowser

from . import __version__
from .cache import Cache
from .server import Job, WrappedServer


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        prog="garmin-wrapped",
        description="Make a year in review from your own Garmin Connect data, on your own computer.",
    )
    parser.add_argument("--port", type=int, default=0, help="local port (default: any free port)")
    parser.add_argument("--no-open", action="store_true", help="print the address without opening a browser")
    parser.add_argument("--demo", action="store_true", help="show made-up data; no key needed")
    parser.add_argument("--cache", action="store_true",
                        help="keep fetched data in ./garmin-wrapped-cache, to reopen it without a key and compare people")
    parser.add_argument("--version", action="version", version=__version__)
    args = parser.parse_args(argv)

    cache = Cache() if args.cache else None
    try:
        server = WrappedServer(port=args.port, job=Job(cache=cache))
    except (OSError, OverflowError) as error:
        print(f"Could not use port {args.port}: {error}")
        return 1

    url = server.url + ("&demo=1" if args.demo else "")
    print(f"Garmin Wrapped is running at:\n\n  {url}\n\nPress Ctrl+C here when you are done.", flush=True)
    if cache:
        print(f"\nFetched data is kept in {cache.folder}", flush=True)
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()
    return 0
