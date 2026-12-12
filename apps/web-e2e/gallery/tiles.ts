import { GALLERY_APPS, type GalleryAppName, galleryEntries } from "./apps";
import { entryStates, openState, settle } from "./capture";
import { unreachableTiles } from "./layout";
import { expect, test } from "./test";

/** A clickable tile the keyboard does not reach yet, by its test id or, without one, its text. */
export type KnownUnreachableTile = {
  readonly entry: string;
  readonly tile: string;
  /** Why it is not fixed with the others. */
  readonly because: string;
};

/**
 * One test per gallery entry of an app: in every state, every tile or card that reacts to the
 * pointer is a control that Tab reaches, or has one stretched over it (`unreachableTiles` in
 * layout.ts). The tiles listed in `known` are left out, each with its reason.
 */
export const describeTileReach = (
  appName: GalleryAppName,
  known: readonly KnownUnreachableTile[]
) => {
  const app = GALLERY_APPS[appName];
  for (const entry of galleryEntries(app)) {
    test(`${entry}: every clickable tile and card is reached by Tab`, async ({
      page,
      gallerySize,
    }) => {
      test.skip(gallerySize.isPhone, "The tiles are the same components at every width.");
      const knownHere = new Set(known.filter(tile => tile.entry === entry).map(({ tile }) => tile));
      const { states } = await entryStates(page, app, entry);
      for (const state of states) {
        await openState(
          page,
          app,
          { entry, state: state.name, theme: app.themes[0] ?? "light" },
          state.texts
        );
        await settle(page);
        const unreachable = (await unreachableTiles(page))
          .map(({ testId, text }) => (testId === "" ? text : testId))
          .filter(tile => !knownHere.has(tile));
        expect(unreachable, `${entry} ${state.name}`).toEqual([]);
      }
    });
  }
};
