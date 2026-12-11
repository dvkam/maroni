import type * as Mobile from "./mobile/index";
import type * as Web from "./index";

// The mobile app's bundler replaces every import of this package with ./mobile. If the two
// entry points stop exporting the same names, code that compiles against one of them breaks
// at run time on the other. This file makes that a type error instead.
type MissingFrom<Other, Self> = Exclude<keyof Self, keyof Other>;

type Nothing<T extends never> = T;

/** Names the web entry point exports and the mobile one does not. Must be empty. */
export type MissingOnMobile = Nothing<MissingFrom<typeof Mobile, typeof Web>>;
/** Names the mobile entry point exports and the web one does not. Must be empty. */
export type MissingOnWeb = Nothing<MissingFrom<typeof Web, typeof Mobile>>;
