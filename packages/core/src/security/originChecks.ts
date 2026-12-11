import { type SecurityFinding, type ThreatListAdapter } from "./types";

// A scheme is only taken as one when a slash follows, so that "localhost:3000" stays a host
// with a port.
const SCHEME = /^[a-z][a-z0-9+.-]*:(?=\/)/i;
const LEADING_SLASHES = /^\/+/;
const AUTHORITY_END = /[/?#]/;

// Written as code points because they are hard to tell from ASCII when reading the source.
const IDEOGRAPHIC_FULL_STOP = String.fromCodePoint(0x3002);
const ELLIPSIS = String.fromCodePoint(0x2026);

// The longest name DNS allows.
const MAX_HOST_LENGTH = 253;
const HOST_NAME = /^[a-z0-9.-]+$/;
const SHOWN_HOST_LENGTH = 80;

const withoutTrailingDots = (host: string): string => {
  let end = host.length;
  while (end > 0 && host[end - 1] === ".") {
    end -= 1;
  }
  return host.slice(0, end);
};

/**
 * The host name of a URL or of a bare domain, in lower case, read the way a browser reads it:
 * a backslash counts as a slash, user info ends at the last "@", percent-encoded letters are
 * decoded, full-width letters and dots are mapped to ASCII, and a trailing dot is dropped.
 *
 * Written out instead of using `URL`, whose `hostname` is not implemented on every engine the
 * mobile app runs on.
 */
export const hostOf = (origin: string): string | undefined => {
  const url = origin.trim().replaceAll("\\", "/").replace(SCHEME, "").replace(LEADING_SLASHES, "");
  const authorityEnd = url.search(AUTHORITY_END);
  const authority = authorityEnd === -1 ? url : url.slice(0, authorityEnd);
  const hostAndPort = authority.slice(authority.lastIndexOf("@") + 1);
  const portStart = hostAndPort.startsWith("[")
    ? hostAndPort.indexOf("]") + 1
    : hostAndPort.indexOf(":");
  const host = portStart <= 0 ? hostAndPort : hostAndPort.slice(0, portStart);
  let decoded = host;
  try {
    decoded = decodeURIComponent(host);
  } catch {
    // Left as written: the "%" that remains marks it as not a valid name.
  }
  const normalised = withoutTrailingDots(
    decoded.normalize("NFKC").toLowerCase().replaceAll(IDEOGRAPHIC_FULL_STOP, ".")
  );
  return normalised === "" ? undefined : normalised;
};

/** A host name short enough to show in a notice. */
export const shownHost = (host: string): string =>
  host.length > SHOWN_HOST_LENGTH ? `${host.slice(0, SHOWN_HOST_LENGTH)}${ELLIPSIS}` : host;

const isAscii = (text: string): boolean => {
  for (let index = 0; index < text.length; index++) {
    if (text.charCodeAt(index) > 127) {
      return false;
    }
  }
  return true;
};

/**
 * Checks the address of a site: the one that sent a request, which callers pass only when the
 * protocol vouches for it, or the one a sign-in message names. A clean result says that the
 * name is not on the list and does not imitate another; it does not say the site is safe.
 */
export const inspectOrigin = (origin: string, threatList: ThreatListAdapter): SecurityFinding[] => {
  const host = hostOf(origin);
  if (host === undefined) {
    return [];
  }
  const findings: SecurityFinding[] = [];
  if (threatList.hasDomain(host)) {
    findings.push({
      code: "BLOCKLISTED_ORIGIN",
      severity: "critical",
      title: "This site is on the list of known scams",
      detail: `${shownHost(host)} is on the list of scam sites built into this app.`,
    });
  }
  const otherAlphabet = {
    code: "HOMOGLYPH_ORIGIN",
    severity: "critical",
    title: "The site's address may imitate another one",
    detail: `${shownHost(host)} contains characters from outside the basic Latin alphabet. Such an address can look identical to one you know. Compare it letter by letter before you continue.`,
  } as const;
  if (!isAscii(host)) {
    findings.push(otherAlphabet);
  } else if (host.length > MAX_HOST_LENGTH || !HOST_NAME.test(host)) {
    findings.push({
      ...otherAlphabet,
      detail: `${shownHost(host)} is not written like the name of a site. An address written this way can make the request look as if it came from another site. Compare it with the address in your browser before you continue.`,
    });
  } else if (host.split(".").some(label => label.startsWith("xn--"))) {
    // A name with letters from another alphabet is the same thing whether it arrives as
    // written or in its "xn--" encoding.
    findings.push(otherAlphabet);
  }
  return findings;
};
