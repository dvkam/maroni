import { formatPreflightDisplay, getSigningTypeFromPayload } from "@maroni/core";
import { useState } from "react";

import { checkMessageToSign } from "./checkMessageToSign";
import { WhatChangesCard } from "./WhatChangesCard";
import { type WhatChangesCheck, isSigningGated } from "./whatChangesCheck";
import { act, render, screen, userEvent, within } from "../testUtils";
import { type MaroniUi, installMaroniUi } from "../utils/maroniUi";

const maroniApi = (): MaroniUi => {
  const api: unknown = Reflect.get(window, "maroniApi");
  if (api === undefined) {
    throw new Error("window.maroniApi is not installed");
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- installMaroniUi put it there
  return api as MaroniUi;
};

const toHex = (text: string) =>
  Array.from(new TextEncoder().encode(text), byte => byte.toString(16).padStart(2, "0")).join("");

// A Micheline string packed the way sign-in messages are: 05, 01, a four-byte length, the text.
const packedString = (text: string) => {
  const hex = toHex(text);
  return `0501${(hex.length / 2).toString(16).padStart(8, "0")}${hex}`;
};

const checkOf = (payload: string, verifiedOrigin?: string) =>
  checkMessageToSign({
    payload,
    signingType: getSigningTypeFromPayload(payload),
    verifiedOrigin,
  });

const PLAIN_MESSAGE = toHex("Hello from Maroni");
// A packed number: data for a contract, not a message.
const PACKED_DATA = "050001";
// An operation offered as a message.
const RAW_OPERATION = `03${"ab".repeat(40)}`;
const SIGN_IN = packedString(
  "Tezos Signed Message: mydapp.com 2021-01-14T15:16:04Z mydapp.com would like you to sign in with tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h."
);

const ACKNOWLEDGEMENT = "I verified the risk and want to sign";

// The design system's secondary text, which each theme defines for the surfaces the card is on.
const SECONDARY_TEXT = { color: "var(--maroni-color-text-secondary)" };

const signNothing = () => undefined;

// The card with a sign button that obeys its gate, as the signing dialogs wire it.
const SignWithCard = ({
  check,
  onSign = signNothing,
}: {
  check: WhatChangesCheck;
  onSign?: () => void;
}) => {
  const [acknowledged, setAcknowledged] = useState(false);
  return (
    <>
      <WhatChangesCard
        acknowledged={acknowledged}
        check={check}
        onAcknowledgedChange={setAcknowledged}
      />
      <button disabled={isSigningGated(check, acknowledged)} onClick={onSign} type="button">
        Sign
      </button>
    </>
  );
};

describe("<WhatChangesCard />", () => {
  it("says quietly what was checked for a readable message, and signs with one click", async () => {
    const user = userEvent.setup();
    const onSign = vi.fn<() => void>();
    render(<SignWithCard check={checkOf(PLAIN_MESSAGE)} onSign={onSign} />);

    const card = screen.getByRole("region", { name: "No problems found" });
    expect(card).toBeVisible();
    // The limits of a message check, then what not knowing the site means; nothing about operations.
    expect(
      screen.getByText(
        "This check does not guarantee that signing is safe. It checks whether you are asked to sign a readable message, a sign-in message, or data that could authorise an operation or that a contract could act on, and whether the names of the sites involved use letters that imitate other sites. It cannot tell what a message means to the site that asked, or what that site will do with your signature. Maroni does not yet recognise known scam sites. Maroni can't confirm which site sent this request, so it can't check that a sign-in message is for that site."
      )
    ).toBeVisible();
    expect(card).not.toHaveTextContent(/on chain|preview|site's address/);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/^(Caution|High risk):/)).not.toBeInTheDocument();

    await act(async () => user.click(screen.getByRole("button", { name: "Sign" })));
    expect(onSign).toHaveBeenCalledTimes(1);
  });

  it("shows the findings for packed data without asking for anything", () => {
    render(<SignWithCard check={checkOf(PACKED_DATA)} />);

    expect(screen.getByRole("region", { name: "Check this before you sign" })).toBeVisible();
    expect(screen.getByText("Caution: The data to sign is not a readable message")).toBeVisible();
    expect(screen.getByText(/structured data meant for a smart contract/)).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign" })).toBeEnabled();
  });

  it("keeps signing disabled for an operation offered as a message until the risk is acknowledged", async () => {
    const user = userEvent.setup();
    render(<SignWithCard check={checkOf(RAW_OPERATION)} />);

    expect(screen.getByRole("region", { name: "Signing this is not recommended" })).toBeVisible();
    expect(screen.getByText("High risk: This is an operation, not a message")).toBeVisible();
    const gate = screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT });
    const sign = screen.getByRole("button", { name: "Sign" });
    expect(gate).not.toBeChecked();
    expect(sign).toBeDisabled();

    await act(async () => user.click(gate));
    expect(gate).toBeChecked();
    expect(sign).toBeEnabled();

    // From the keyboard as well: Space unticks it, and signing is disabled again.
    gate.focus();
    await act(async () => user.keyboard(" "));
    expect(gate).not.toBeChecked();
    expect(sign).toBeDisabled();
  });

  it("says that the check could not run, and leaves signing possible", () => {
    render(<SignWithCard check={{ state: "failed" }} />);

    expect(screen.getByRole("region", { name: "This request could not be checked" })).toBeVisible();
    expect(screen.getByText(/You can still sign it/)).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign" })).toBeEnabled();
  });

  it("keeps the local risk gate and shows the preview failure", () => {
    const risk = checkOf(RAW_OPERATION);
    if (risk.state !== "done") {
      throw new Error("Expected a local risk");
    }
    render(<SignWithCard check={{ ...risk, state: "failed" }} />);
    expect(screen.getByText("The balance preview could not finish.")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Sign" })).toBeDisabled();
  });

  it("checks a sign-in message against the verified site that asked for it", () => {
    render(<SignWithCard check={checkOf(SIGN_IN, "evil.example")} />);

    expect(screen.getByText("High risk: The sign-in message is for another site")).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign" })).toBeDisabled();
    expect(
      screen.getByText(/The site that sent this request is verified, so Maroni also checked/)
    ).toBeVisible();
    expect(screen.queryByText(/can't confirm which site/)).not.toBeInTheDocument();
  });

  it("says when it cannot tell which site asked", () => {
    render(<SignWithCard check={checkOf(SIGN_IN)} />);

    expect(screen.getByRole("region", { name: "No problems found" })).toBeVisible();
    expect(screen.getByText(/can't confirm which site sent this request/)).toBeVisible();
  });

  it("says the direction of a balance change in words and gives the amount no sign", () => {
    const check: WhatChangesCheck = {
      state: "done",
      siteNote: "",
      display: formatPreflightDisplay({
        verdict: "clear",
        findings: [],
        balanceChanges: [
          { kind: "tez", symbol: "tez", delta: "-1500000", decimals: 6 },
          { kind: "fa2", symbol: "USDt", contract: "KT1", tokenId: "0", delta: "5", decimals: 0 },
        ],
      }),
    };
    render(<SignWithCard check={check} />);

    const changes = within(screen.getByRole("list", { name: "Balance changes" }));
    expect(changes.getAllByRole("listitem").map(row => row.textContent)).toEqual([
      "You send1.5 tez",
      "You receive5 USDt",
    ]);
    // An operation's result gets the limits of an operation check.
    expect(screen.getByText(/The result on chain can differ from this preview\./)).toBeVisible();
  });

  it("gives the limits of the check, its notes and its spinner the secondary text colour", () => {
    const check: WhatChangesCheck = {
      state: "done",
      siteNote: "",
      display: formatPreflightDisplay({
        verdict: "clear",
        findings: [
          {
            code: "SIMULATION_UNAVAILABLE",
            severity: "info",
            title: "No preview",
            detail: "The preview could not run.",
          },
        ],
        balanceChanges: [],
      }),
    };
    const { unmount } = render(<SignWithCard check={check} />);

    const card = screen.getByRole("region", { name: "No problems found" });
    expect(within(card).getByText(/does not guarantee/)).toHaveStyle(SECONDARY_TEXT);
    const note = within(card).getByText("Note: No preview").closest("li");
    expect(note?.querySelector("svg")).toHaveStyle(SECONDARY_TEXT);
    // Body text stays body text.
    expect(within(card).getByText("The preview could not run.")).not.toHaveStyle(SECONDARY_TEXT);
    unmount();

    render(<SignWithCard check={{ state: "pending" }} />);
    const pending = screen.getByRole("region", { name: "Checking what this operation does" });
    expect(within(pending).getByText(/You can sign before it finishes/)).toHaveStyle(
      SECONDARY_TEXT
    );
    expect(within(pending).getByRole("status", { hidden: true })).toHaveStyle(SECONDARY_TEXT);
  });

  it("keeps the limits of the check in secondary text inside the warning box", () => {
    render(<SignWithCard check={checkOf(RAW_OPERATION)} />);

    const card = screen.getByRole("region", { name: "Signing this is not recommended" });
    expect(within(card).getByText(/does not guarantee/)).toHaveStyle(SECONDARY_TEXT);
  });

  it("colours caution, high risk and a received amount with the status roles", () => {
    const { unmount } = render(<SignWithCard check={checkOf(PACKED_DATA)} />);
    const caution = screen.getByText("Caution: The data to sign is not a readable message");
    expect(caution.closest("li")?.querySelector("svg")).toHaveStyle({
      color: "var(--maroni-color-warning)",
    });
    unmount();

    const { unmount: unmountRisk } = render(<SignWithCard check={checkOf(RAW_OPERATION)} />);
    const risk = screen.getByText("High risk: This is an operation, not a message");
    expect(risk.closest("li")?.querySelector("svg")).toHaveStyle({
      color: "var(--maroni-color-error)",
    });
    unmountRisk();

    const check: WhatChangesCheck = {
      state: "done",
      siteNote: "",
      display: formatPreflightDisplay({
        verdict: "clear",
        findings: [],
        balanceChanges: [{ kind: "tez", symbol: "tez", delta: "2500000", decimals: 6 }],
      }),
    };
    render(<SignWithCard check={check} />);
    const received = within(screen.getByRole("list", { name: "Balance changes" })).getByText(
      /2\.5 tez/
    );
    expect(received).toHaveStyle({ color: "var(--maroni-color-success)" });
  });

  it("puts the acknowledgement in the machine-interface catalogue", async () => {
    installMaroniUi(window);
    const api = maroniApi();
    render(<SignWithCard check={checkOf(RAW_OPERATION)} />);

    const findGate = () => api.list().find(control => control.label === ACKNOWLEDGEMENT);
    const gate = findGate();
    expect(gate).toMatchObject({ role: "checkbox", enabled: true, checked: false });

    await act(() => api.invoke(gate?.id ?? ""));
    expect(findGate()).toMatchObject({ checked: true });
    expect(screen.getByRole("button", { name: "Sign" })).toBeEnabled();
  });
});
