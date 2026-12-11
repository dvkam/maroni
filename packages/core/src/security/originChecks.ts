import { type SecurityFinding, type ThreatListAdapter } from "./types";

// scheme://user@host:port/path, of which only the host is wanted. Written out instead of using
// `URL`, whose `hostname` is not implemented on every engine the mobile app runs on.
const HOST = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/?#]*@)?([^/?#:]+)/i;

/** The host name of a URL or of a bare domain, in lower case. */
export const hostOf = (origin: string): string | undefined =>
  HOST.exec(origin.trim())?.[1]?.toLowerCase();

const isAscii = (text: string): boolean =>
  Array.from(text).every(character => (character.codePointAt(0) ?? 0) < 128);

/**
 * Checks the address an app reports for itself. That address is the app's own claim, so a
 * clean result says nothing about who is really asking.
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
      detail: `${host} is on the list of scam sites built into this app.`,
    });
  }
  // A name with letters from another alphabet is the same thing whether it arrives as written
  // or in its "xn--" encoding.
  if (!isAscii(host) || host.split(".").some(label => label.startsWith("xn--"))) {
    findings.push({
      code: "HOMOGLYPH_ORIGIN",
      severity: "critical",
      title: "The site's address may imitate another one",
      detail: `${host} contains characters from outside the basic Latin alphabet. Such an address can look identical to one you know. Compare it letter by letter before you continue.`,
    });
  }
  return findings;
};
