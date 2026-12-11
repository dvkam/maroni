import "@maroni/components/styles.css";
import { applyStoredDisplayPreferences, installMaroniUi } from "@maroni/components";
import { makeQueryClient, makeStore } from "@maroni/state";
import { createRoot } from "react-dom/client";

import "../src/index.css";
import { type GalleryEntry, type GalleryFixture } from "./entry";
import { GalleryScreen } from "./GalleryScreen";
import { GalleryIndex, type GalleryManifest } from "./GalleryIndex";

declare global {
  interface Window {
    /** What the gallery test reads: the entries, or the states of the entry asked for. */
    maroniGallery?: GalleryManifest;
  }
}

// One module per entry, loaded when it is asked for. The file's place is the entry's name.
const modules = import.meta.glob<{ default: GalleryEntry }>("./entries/*/*.tsx");
const entryIds = new Map(
  Object.entries(modules).map(([path, load]) => [
    path.slice("./entries/".length, -".tsx".length),
    load,
  ])
);

const params = new URLSearchParams(window.location.search);

// Every load starts from empty storage, so nothing one state writes reaches the next. Theme and
// motion are then stored under the keys the app reads them from (ColorModeContext.tsx and
// DisplayPreferences.ts in packages/components), and applied by the app's own code.
localStorage.clear();
sessionStorage.clear();
const theme = params.get("theme");
if (theme === "light" || theme === "dark") {
  localStorage.setItem("maroni-color-mode", theme);
}
if (params.get("motion") === "reduce") {
  localStorage.setItem("maroni-reduce-motion", "always");
}
applyStoredDisplayPreferences(window);
installMaroniUi(window);

const root = createRoot(document.getElementById("root")!);

const show = async () => {
  const entryId = params.get("entry");
  const stateName = params.get("state");
  const load = entryId === null ? undefined : entryIds.get(entryId);
  if (entryId === null || load === undefined) {
    window.maroniGallery = { entries: [...entryIds.keys()].sort() };
    root.render(<GalleryIndex entries={[...entryIds.keys()].sort()} />);
    return;
  }
  const entry = (await load()).default;
  const state = stateName === null ? undefined : entry.states[stateName];
  if (state === undefined) {
    const states = Object.entries(entry.states).map(([name, { texts }]) => ({ name, texts }));
    window.maroniGallery = { entries: [entryId], states, cataloged: entry.cataloged };
    root.render(<GalleryIndex entries={[entryId]} states={states} />);
    return;
  }
  const fixture: GalleryFixture = { store: makeStore(), queryClient: makeQueryClient() };
  await state.setup?.(fixture);
  root.render(<GalleryScreen entry={entry} fixture={fixture} state={state} />);
};

void show();
