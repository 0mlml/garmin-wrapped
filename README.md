# Garmin Wrapped

A year in review for your Garmin Connect data that makes you guess first. It runs entirely on your own computer.

![A quiz question: how many steps did you take this year?](docs/question.webp)

- **Guess, then find out.** Lock in your answers on steps, sleep, sports and more before the reveal.
- **Get judged.** An arbitrary activity grade, and a black box that decides what kind of Garmin user you are.
- **Go head to head.** Compare two people, or two of your own years.
- **Share it.** Save any card as a story, square or wide image.

This is an unofficial project, not affiliated with or endorsed by Garmin.

| | |
|---|---|
| ![The black box's verdict: Dawn Patrol](docs/type.webp) | ![Head to head: who has more hours of road biking](docs/duel.webp) |
| ![The start page with two cached stories](docs/start.webp) | ![The finished cards, ready to save](docs/cards.webp) |

All screenshots show made-up data.

## Run it

You need Python 3.9 or newer and a web browser. There is nothing else to install.

1. [Download the zip](https://github.com/0mlml/garmin-wrapped/archive/refs/heads/main.zip) and unzip it.
2. Open a terminal in the unzipped folder.
   - **Windows:** right-click inside the folder and choose *Open in Terminal*.
   - **macOS:** right-click the folder and choose *New Terminal at Folder*.
3. Start it.
   - **Windows:** `py garmin_wrapped.py`
   - **macOS and Linux:** `python3 garmin_wrapped.py`

Your browser opens a page that walks you through creating a Garmin API key. Fetching a year takes under a minute. Press Ctrl+C in the terminal when you're done.

No key yet? The start page has an example year and an example duel.

If Python is missing, get it from [python.org](https://www.python.org/downloads/). On a Mac, also run `Install Certificates.command` from the new Python folder in Applications.

With [uv](https://docs.astral.sh/uv/) or Nix you can skip the download:

```shell
uvx --from git+https://github.com/0mlml/garmin-wrapped garmin-wrapped
nix run github:0mlml/garmin-wrapped
```

### Options

| Option | What it does |
|---|---|
| `--cache` | Keep fetched data so you can replay it without a key, and compare |
| `--demo` | Go straight to the example year |
| `--port N` | Use a fixed port instead of any free one |
| `--no-open` | Print the address instead of opening a browser |

## Compare two people

Start the app with `--cache`. Each person enters their name and their own key on the same computer, once. Their years then appear under *Cached stories*. Tick two and choose *Compare these two*.

## What happens to your data

- The app connects only to `personal.connectapi.garmin.com`. There are no analytics and no update checks.
- Your key is never written to disk.
- Without `--cache`, your data isn't either. The only files are the images you save.
- With `--cache`, Garmin's responses are kept in `garmin-wrapped-cache`, in the folder you started the app from. There is one readable JSON file per person and year. They can include names and the places your activities started, so don't share them. Delete a story from the start page, or delete the folder.
- The app requests daily summaries, activities and sleep. Daily summaries also contain figures the cards don't use, such as stress and hydration.
- Activity names and places stay off the cards unless you turn them on.

You don't have to take this on trust. The app uses only Python's standard library, and [`garmin.py`](garmin_wrapped_app/garmin.py) is the only file that contacts the internet.

Treat your key like a password. You can delete it from [Garmin Connect](https://connect.garmin.com/app/settings/personalApiToken) once you have your cards.

## Good to know

- A year takes about 30 requests. Garmin doesn't publish its limits. If it asks the app to wait more than two minutes, the app stops and tells you.
- Totals can differ slightly from Garmin Connect. For example, the daily step average only counts days with steps.
- The grade, type and compatibility score are for fun. They are not health advice.
- Garmin accounts in China use a different service and aren't supported.

## Development

| Path | Purpose |
|---|---|
| `garmin_wrapped_app/garmin.py` | Garmin Connect Personal API client |
| `garmin_wrapped_app/stats.py`, `verdict.py` | Turn raw records into the summary, grade and type |
| `garmin_wrapped_app/server.py`, `cache.py` | Local web server and the optional cache |
| `garmin_wrapped_app/web/` | The interface, in plain JavaScript with no build step |

```shell
python3 -m unittest            # run the tests
python3 tools/make_demo.py     # regenerate the example data
```

## License

[MIT](LICENSE)
