import { truncate } from "@maroni/tezos";

import type { DappRequestScope } from "./checkDappRequest";

export const DECLINED_NOTICE_WINDOW_MS = 60_000;

const DAPP_NAME_MAX_LENGTH = 32;

type NoticeWindow = { noticeId: string; openedAt: number; declined: number };

/** The notice each dApp was last shown, by dApp. */
export type DeclinedNoticeWindows = ReadonlyMap<string, NoticeWindow>;

export type DeclinedNoticeStep =
  | { action: "show"; noticeId: string }
  | { action: "update"; noticeId: string; furtherDeclined: number };

/**
 * Decides how to tell the user about a request Maroni declined from a dApp.
 *
 * A dApp gets at most one notice a minute, so that it cannot flood the screen: a refusal within a
 * minute of the dApp's notice updates that notice with the number of requests declined since.
 *
 * @param now - the current time in milliseconds
 */
export const nextDeclinedNotice = (
  windows: DeclinedNoticeWindows,
  peerId: string,
  now: number
): { windows: DeclinedNoticeWindows; step: DeclinedNoticeStep } => {
  const open = new Map(
    [...windows].filter(([, window]) => now - window.openedAt < DECLINED_NOTICE_WINDOW_MS)
  );
  const current = open.get(peerId);
  if (current) {
    const declined = current.declined + 1;
    open.set(peerId, { ...current, declined });
    return {
      windows: open,
      step: { action: "update", noticeId: current.noticeId, furtherDeclined: declined - 1 },
    };
  }
  const noticeId = `declined-dapp-request-${peerId}-${now}`;
  open.set(peerId, { noticeId, openedAt: now, declined: 1 });
  return { windows: open, step: { action: "show", noticeId } };
};

export type DeclinedRequestDescription = {
  dappName: string;
  // Only a domain the protocol vouches for; a dApp's own claim about its address is not shown.
  domain?: string;
} & (
  | { reason: "account"; accountLabel: string }
  | { reason: "network"; requestedNetwork: string; connectedNetworks: readonly string[] }
  | { reason: "scope"; scope: DappRequestScope }
);

// The name is whatever the dApp says it is: keep it to one plain line of bounded length.
const displayDappName = (name: string) => {
  const plain = name
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return truncate(plain || "A dApp", DAPP_NAME_MAX_LENGTH);
};

const DECLINED = "Maroni declined; nothing was signed.";

/** The notice text for a declined request, with the count of further refusals in its minute. */
export const declinedRequestText = (
  description: DeclinedRequestDescription,
  furtherDeclined = 0
): string => {
  const name = displayDappName(description.dappName);
  const dapp = description.domain ? `${name} (${description.domain})` : name;

  let text: string;
  switch (description.reason) {
    case "account":
      text = `${dapp} asked to use ${description.accountLabel}, which you haven't connected to it. ${DECLINED}`;
      break;
    case "network":
      text = `${dapp} asked for ${description.requestedNetwork}, but you connected it on ${description.connectedNetworks.join(" and ")}. ${DECLINED}`;
      break;
    case "scope":
      text =
        description.scope === "sign"
          ? `${dapp} asked you to sign a message, which you didn't allow when connecting. ${DECLINED}`
          : `${dapp} asked you to approve an operation, which you didn't allow when connecting. ${DECLINED}`;
      break;
  }

  if (furtherDeclined === 0) {
    return text;
  }
  const requests = furtherDeclined === 1 ? "request" : "requests";
  return `${text} Maroni declined ${furtherDeclined} more ${requests} from this dApp in the last minute.`;
};
