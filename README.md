# personal-apps

Small web apps hosted on GitHub Pages, usable on phone or desktop.

- Home page: `index.html` lists the apps from `apps.json`.
- Each app lives in its own folder with an `index.html` (for example `tuner/`, `scales/`).

## Add an app

1. Create a folder, e.g. `metronome/`, with a self-contained `index.html`.
2. Add a `← Apps` link to `../` and the shared head tags (manifest, icon) like the existing apps.
3. Add a square `icon.svg` (120×120, rounded corners) to the folder.
4. Add an entry to `apps.json` with `path`, `name`, `icon` and `desc`.

Pages serve over HTTPS, so browser features like the microphone work.
