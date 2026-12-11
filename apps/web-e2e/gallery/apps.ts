import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";

/** A window size the gallery captures an app's screens at. */
export type GallerySize = {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** A phone: touch input, a mobile viewport and a denser screen. */
  readonly isPhone: boolean;
};

export type GalleryTheme = "light" | "dark" | "desktop";

export type GalleryAppName = "web" | "desktop";

export type GalleryApp = {
  readonly name: GalleryAppName;
  /** The app's workspace, where its gallery lives in gallery/ and is built to dist-gallery/. */
  readonly dir: string;
  readonly port: number;
  /** The themes the app shows its screens in; the desktop app has one of its own. */
  readonly themes: readonly GalleryTheme[];
};

// The web app is responsive: a laptop window and a phone.
export const WEB_WIDE: GallerySize = { name: "wide", width: 1280, height: 800, isPhone: false };
export const WEB_PHONE: GallerySize = { name: "phone", width: 390, height: 844, isPhone: true };
// The Electron window's default size (createWindow in apps/desktop/public/electron.js).
export const DESKTOP_WINDOW: GallerySize = {
  name: "window",
  width: 1440,
  height: 1024,
  isPhone: false,
};

const appsDir = resolve(import.meta.dirname, "../..");

export const GALLERY_APPS: Readonly<Record<GalleryAppName, GalleryApp>> = {
  web: { name: "web", dir: join(appsDir, "web"), port: 4320, themes: ["light", "dark"] },
  desktop: { name: "desktop", dir: join(appsDir, "desktop"), port: 4321, themes: ["desktop"] },
};

export const galleryOrigin = (app: GalleryApp) => `http://127.0.0.1:${app.port}`;

/** The gallery's entries of an app, named by their files: `<feature>/<screen>`. */
export const galleryEntries = (app: GalleryApp): string[] => {
  const entriesDir = join(app.dir, "gallery", "entries");
  return readdirSync(entriesDir, { withFileTypes: true })
    .filter(feature => feature.isDirectory())
    .flatMap(feature =>
      readdirSync(join(entriesDir, feature.name))
        .filter(file => file.endsWith(".tsx"))
        .map(file => `${feature.name}/${file.slice(0, -".tsx".length)}`)
    )
    .toSorted();
};

/** Where captures go: $MARONI_SCREENS_DIR, or screens/ in this workspace. */
export const SCREENS_DIR = resolve(
  process.env["MARONI_SCREENS_DIR"] ?? join(import.meta.dirname, "..", "screens")
);
