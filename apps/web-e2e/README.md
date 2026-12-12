# @maroni/web-e2e

Playwright tests that run in the pinned Chromium Headless Shell, with no network: every request
that leaves the page's own origin is answered by the suite's fixtures (`src/network.ts`) or fails
the test.

- `flows/`: UI flows of the built web app (`pnpm --filter @maroni/web-e2e run test:flows`, workflow
  "Web UI Flows").
- `gallery/`: the screen gallery, described below.

## Screen gallery

The gallery renders screens of the web and desktop apps from their real components, with fixture
state, so that they can be looked at, including states an ordinary flow does not reach: a dApp's
signing request, a wallet with thousands of tokens, a running wrong-password wait. It saves a
screenshot of every state and short recordings of interactions, with an `index.html` that shows
them all.

- Each app has its own gallery page in `gallery/` of its workspace (`apps/web/gallery`,
  `apps/desktop/gallery`). It is built with the app's own Vite configuration
  (`vite.gallery.config.*`) into `dist-gallery/`, which neither the app's build nor a release
  includes. An entry mounts the component the app uses, in the app's providers (store, query
  cache, modal and drawer, router), in the app's theme; on desktop, pages sit next to the side
  menu. Only the outside world is fixed: the node and TzKT answer from this suite's fixtures, the
  pictures are placeholders, and the clock is fixed at 2026-12-11 10:00 UTC.
- `gallery/web/entries.spec.ts` and `gallery/desktop/entries.spec.ts` open every state of every
  entry in each theme and size of the app (web: light and dark, 1280×800 and a 390×844 phone;
  desktop: the Electron window's 1440×1024), wait for the texts the state declares, check that
  every control is in `window.maroniApi` when the entry asks for it, and save a screenshot once
  fonts have loaded and movement has stopped. When a screen does not fit the window, a second
  screenshot with the window made tall enough (`<size>-full`) follows. Each state is also checked
  not to scroll sideways, on the phone at 320 pixels wide as well, and on the phone to have no
  field under 16px, which a phone's browser would zoom into.
- `gallery/web/tiles.spec.ts` and `gallery/desktop/tiles.spec.ts` check every entry for tiles and
  cards that react to the pointer but cannot be reached with Tab.
- The other specs in `gallery/web` and `gallery/desktop` drive interactions, check what matters
  on the screen (a gate that keeps Sign disabled, a windowed list, a countdown) and record them.

### Run it

```sh
pnpm exec turbo run build --filter=@maroni/desktop^... --filter=@maroni/web-e2e^...
pnpm --filter @maroni/web --filter @maroni/desktop run build:gallery
MARONI_CHROMIUM_EXECUTABLE=/path/to/chrome-headless-shell pnpm --filter @maroni/web-e2e run test:gallery
```

Captures go to `$MARONI_SCREENS_DIR`, by default a `screens` directory in this workspace that a
run creates (ignored by git), as
`<feature>/<screen>--<state>--<theme>--<size>.png` and `.webm`. Open `index.html` there. In CI
the directory is the `screen-gallery` artifact of every "Web UI Flows" run, pull requests
included. Recordings need Playwright's ffmpeg (`ffmpeg-1013` for Playwright 1.65) in the
browsers cache.

To look at one state in a browser, serve a gallery build (`node serve-dist.ts --root
../web/dist-gallery --port 4320`) and open
`http://127.0.0.1:4320/gallery/index.html?entry=batch/cart&state=one-account&theme=dark`, or the
page without parameters for a list of entries.

### Add a screen

1. Add `apps/<app>/gallery/entries/<feature>/<screen>.tsx`. Its default export is
   `defineEntry({ opens, cataloged, states })`: `opens` says whether the app shows the screen in
   its modal, its drawer (web) or as a page; each state names the texts that define it, a `setup`
   that fills the store, the query cache or browser storage (`gallery/fixtures.ts` has the
   fixture wallet), and a `render` that returns the app's component.
2. Build that app's gallery and run `test:gallery`. The entry is captured in every theme and size
   without a test of its own.
3. For an interaction, add a spec next to the others in `gallery/<app>/`, with `openState`,
   `screenshot` and `record` from `gallery/capture.ts`. A request the screen makes that the
   suite does not answer fails the run: add its answer to `gallery/test.ts` or to the test.
