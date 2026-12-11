import {
  DECLINED_NOTICE_WINDOW_MS,
  type DeclinedNoticeWindows,
  declinedRequestText,
  nextDeclinedNotice,
} from "./declinedRequestNotice";

describe("nextDeclinedNotice", () => {
  const start = 1_000_000;

  it("shows a notice for a dApp's first refusal", () => {
    const { step } = nextDeclinedNotice(new Map(), "dapp", start);

    expect(step.action).toBe("show");
  });

  it("updates the notice with a count for further refusals within a minute", () => {
    const first = nextDeclinedNotice(new Map(), "dapp", start);
    const second = nextDeclinedNotice(first.windows, "dapp", start + 1_000);
    const third = nextDeclinedNotice(second.windows, "dapp", start + DECLINED_NOTICE_WINDOW_MS - 1);

    expect(second.step).toEqual({
      action: "update",
      noticeId: first.step.noticeId,
      furtherDeclined: 1,
    });
    expect(third.step).toEqual({
      action: "update",
      noticeId: first.step.noticeId,
      furtherDeclined: 2,
    });
  });

  it("shows a new notice for another dApp", () => {
    const first = nextDeclinedNotice(new Map(), "dapp", start);
    const other = nextDeclinedNotice(first.windows, "other dapp", start + 1_000);

    expect(other.step.action).toBe("show");
    expect(other.step.noticeId).not.toBe(first.step.noticeId);
  });

  it("shows a new notice once a minute has passed", () => {
    const first = nextDeclinedNotice(new Map(), "dapp", start);
    const later = nextDeclinedNotice(first.windows, "dapp", start + DECLINED_NOTICE_WINDOW_MS);
    const again = nextDeclinedNotice(later.windows, "dapp", start + DECLINED_NOTICE_WINDOW_MS + 1);

    expect(later.step.action).toBe("show");
    expect(later.step.noticeId).not.toBe(first.step.noticeId);
    expect(again.step).toEqual({
      action: "update",
      noticeId: later.step.noticeId,
      furtherDeclined: 1,
    });
  });

  it("does not change the windows it is given", () => {
    const windows: DeclinedNoticeWindows = new Map();
    nextDeclinedNotice(windows, "dapp", start);

    expect(windows.size).toBe(0);
  });
});

describe("declinedRequestText", () => {
  it("names the account the dApp asked for", () => {
    expect(
      declinedRequestText({
        dappName: "Swap",
        domain: "swap.example",
        reason: "account",
        accountLabel: "Savings",
      })
    ).toBe(
      "Swap (swap.example) asked to use Savings, which you haven't connected to it. Maroni declined; nothing was signed."
    );
  });

  it("names the network the dApp asked for and the one it was connected on", () => {
    expect(
      declinedRequestText({
        dappName: "Swap",
        reason: "network",
        requestedNetwork: "ghostnet",
        connectedNetworks: ["mainnet"],
      })
    ).toBe(
      "Swap asked for ghostnet, but you connected it on mainnet. Maroni declined; nothing was signed."
    );
  });

  it.each([
    ["sign", "Swap asked you to sign a message, which you didn't allow when connecting."],
    [
      "operation",
      "Swap asked you to approve an operation, which you didn't allow when connecting.",
    ],
  ] as const)("describes a %s request that was not allowed", (scope, sentence) => {
    expect(declinedRequestText({ dappName: "Swap", reason: "scope", scope })).toBe(
      `${sentence} Maroni declined; nothing was signed.`
    );
  });

  it("adds the count of further refusals", () => {
    const description = { dappName: "Swap", reason: "scope", scope: "sign" } as const;

    expect(declinedRequestText(description, 1)).toMatch(
      /Maroni declined 1 more request from this dApp in the last minute\.$/
    );
    expect(declinedRequestText(description, 3)).toMatch(
      /Maroni declined 3 more requests from this dApp in the last minute\.$/
    );
  });

  it("shows the dApp's own name as one plain line of at most 32 characters", () => {
    const text = declinedRequestText({
      dappName: "A‮very\nlong   name that goes on and on and on",
      reason: "scope",
      scope: "sign",
    });

    expect(text.startsWith("A very long name that goes on... asked")).toBe(true);
  });
});
