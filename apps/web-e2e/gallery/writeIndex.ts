import { readdir, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import { SCREENS_DIR } from "./apps";

type Capture = {
  readonly path: string;
  readonly feature: string;
  readonly screen: string;
  readonly state: string;
  readonly variant: string;
  readonly isVideo: boolean;
};

const escape = (text: string) => text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);

const listFiles = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map(async entry =>
      entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)]
    )
  );
  return nested.flat();
};

// `<feature>/<screen>--<state>--<theme>--<size>.png` or `.webm`.
const parse = (file: string): Capture | undefined => {
  const path = relative(SCREENS_DIR, file).split(sep).join("/");
  const match = /^(.+)\/([^/]+?)--([^/]+?)--([^/]+?)--([^/]+?)\.(png|webm)$/.exec(path);
  if (match === null) {
    return undefined;
  }
  const [, feature = "", screen = "", state = "", theme = "", size = "", extension] = match;
  return {
    path,
    feature,
    screen,
    state,
    variant: `${theme}, ${size}`,
    isVideo: extension === "webm",
  };
};

const groupBy = <T>(items: readonly T[], key: (item: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  }
  return [...groups].toSorted(([a], [b]) => a.localeCompare(b));
};

const figure = (capture: Capture) => {
  const src = capture.path.split("/").map(encodeURIComponent).join("/");
  const media = capture.isVideo
    ? `<video src="${src}" controls muted loop preload="metadata"></video>`
    : `<a href="${src}"><img src="${src}" alt="${escape(`${capture.screen}, ${capture.state}`)}" loading="lazy"></a>`;
  const caption = `${capture.state} · ${capture.variant}${capture.isVideo ? " · recording" : ""}`;
  return `<figure>${media}<figcaption>${escape(caption)}</figcaption></figure>`;
};

const page = (captures: readonly Capture[]) => {
  const features = groupBy(captures, capture => capture.feature);
  const contents = features
    .map(([feature]) => `<a href="#${escape(feature)}">${escape(feature)}</a>`)
    .join(" · ");
  const sections = features
    .map(([feature, inFeature]) => {
      const screens = groupBy(inFeature, capture => capture.screen)
        .map(([screen, ofScreen]) => {
          const states = groupBy(ofScreen, capture => capture.state)
            .map(([, ofState]) => `<div class="row">${ofState.map(figure).join("")}</div>`)
            .join("");
          return `<h3>${escape(screen)}</h3>${states}`;
        })
        .join("");
      return `<section id="${escape(feature)}"><h2>${escape(feature)}</h2>${screens}</section>`;
    })
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Maroni screen gallery</title>
<style>
body { margin: 24px; font: 14px/1.5 system-ui, sans-serif; color: #1a1a1a; background: #f4f4f6; }
h2 { margin-top: 48px; border-bottom: 1px solid #ccc; }
h3 { margin: 24px 0 8px; }
.row { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start; margin-bottom: 16px; }
figure { margin: 0; max-width: 480px; }
img, video { display: block; max-width: 480px; max-height: 640px; border: 1px solid #ccc; background: #fff; }
figcaption { margin-top: 4px; color: #555; }
</style>
</head>
<body>
<h1>Maroni screen gallery</h1>
<p>${captures.length} captures. Each row is one state; click a screenshot to see it at full size.</p>
<nav>${contents}</nav>
${sections}
</body>
</html>
`;
};

/**
 * Writes index.html into the capture directory: every screenshot and recording, grouped by
 * feature and screen, with the state, theme and size as the caption. It links the files
 * relatively and loads nothing else, so the directory can be copied or downloaded as it is.
 */
export default async function writeIndex() {
  const captures = (await listFiles(SCREENS_DIR))
    .map(parse)
    .filter(capture => capture !== undefined);
  if (captures.length > 0) {
    await writeFile(join(SCREENS_DIR, "index.html"), page(captures));
  }
}
