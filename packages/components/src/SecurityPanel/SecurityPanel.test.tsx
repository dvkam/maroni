import { type PasswordAttempts } from "@maroni/state";
import { createManualClock } from "@maroni/test-utils";

import { PasswordAttemptsStatus, formatCountdown } from "./PasswordAttemptsStatus";
import { SecurityPanel } from "./SecurityPanel";
import { act, render, screen, within } from "../testUtils";

const START = Date.parse("2026-01-01T10:00:00.000Z");
const MINUTE = 60_000;

const ONE_MINUTE_LATER = { afterMoreFailures: 1, waitMs: MINUTE };

// The design system's secondary text, which each theme defines for its own surfaces.
const SECONDARY_TEXT = { color: "var(--maroni-color-text-secondary)" };

// Answers like the stored count would, at whatever time it is asked.
const attemptsReader =
  (failedCount: number, lockedUntilMs: number | null) =>
  async (nowMs: number): Promise<PasswordAttempts> =>
    Promise.resolve({
      failedCount,
      waitEndsAtMs: lockedUntilMs !== null && nowMs < lockedUntilMs ? lockedUntilMs : null,
      nextWait: ONE_MINUTE_LATER,
    });

const renderStatus = (read: (nowMs: number) => Promise<PasswordAttempts>) => {
  const clock = createManualClock(START);
  const result = render(<PasswordAttemptsStatus attentionColor="red" clock={clock} read={read} />);
  return { clock, ...result };
};

const advance = async (clock: ReturnType<typeof createManualClock>, ms: number) => {
  await act(async () => {
    clock.advance(ms);
    await Promise.resolve();
  });
};

describe("<PasswordAttemptsStatus />", () => {
  it("counts a running wait down by the clock it is given, then says what comes next", async () => {
    const { clock } = renderStatus(attemptsReader(3, START + MINUTE));

    expect(await screen.findByText("3 failed attempts in a row")).toBeVisible();
    const timer = screen.getByRole("timer");
    expect(timer).toHaveTextContent("1:00");
    expect(timer).toHaveStyle({ fontVariantNumeric: "tabular-nums", minWidth: "5ch" });

    await advance(clock, 1000);
    expect(screen.getByRole("timer")).toHaveTextContent("0:59");

    await advance(clock, 49_500);
    expect(screen.getByRole("timer")).toHaveTextContent("0:10");

    await advance(clock, 9_500);
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    const nextWait = screen.getByText("The next wrong password starts a wait of 1 minute.");
    expect(nextWait).toBeVisible();
    expect(nextWait).toHaveStyle(SECONDARY_TEXT);
    expect(screen.getByText("3 failed attempts in a row")).toBeVisible();
  });

  it("keeps the newest reading when an older one settles late", async () => {
    const answers: ((attempts: PasswordAttempts) => void)[] = [];
    const { clock } = renderStatus(
      async () =>
        new Promise(resolve => {
          answers.push(resolve);
        })
    );
    await advance(clock, 1000);

    await act(async () => {
      answers[1]?.({ failedCount: 2, waitEndsAtMs: null, nextWait: ONE_MINUTE_LATER });
      await Promise.resolve();
    });
    await act(async () => {
      answers[0]?.({ failedCount: 0, waitEndsAtMs: null, nextWait: null });
      await Promise.resolve();
    });

    expect(screen.getByText("2 failed attempts in a row")).toBeVisible();
    expect(screen.queryByText("No failed attempts")).not.toBeInTheDocument();
  });

  it("stops its clock when it goes away", async () => {
    const { clock, unmount } = renderStatus(attemptsReader(0, null));
    expect(await screen.findByText("No failed attempts")).toBeVisible();
    expect(clock.listeners()).toBe(1);

    unmount();

    expect(clock.listeners()).toBe(0);
  });

  it.each([
    [15 * MINUTE, "15:00"],
    [MINUTE, "1:00"],
    [59_001, "1:00"],
    [1, "0:01"],
    [0, "0:00"],
  ])("shows %i ms left as %s", (ms, shown) => {
    expect(formatCountdown(ms)).toBe(shown);
  });
});

describe("<SecurityPanel />", () => {
  it("renders each group as a titled section with its status, statements and actions", () => {
    render(
      <SecurityPanel
        groups={[
          {
            title: "Your password",
            facts: [
              { title: "First", text: "Plain words.", detail: "PBKDF2-SHA-256" },
              { title: "Second", text: "More plain words." },
            ],
            status: <p>Status line</p>,
            actions: <button type="button">Change password</button>,
          },
          { title: "Backups", facts: [{ title: "Third", text: "Last words." }] },
        ]}
      />
    );

    const password = screen.getByRole("region", { name: "Your password" });
    expect(within(password).getByRole("heading", { level: 3 })).toHaveTextContent("Your password");
    expect(within(password).getByText("Status line")).toBeVisible();
    expect(
      within(password)
        .getAllByRole("listitem")
        .map(item => item.textContent)
    ).toEqual(["FirstPlain words.PBKDF2-SHA-256", "SecondMore plain words."]);
    // The explanations and details are secondary text; the statements' titles are body text.
    expect(within(password).getByText("Plain words.")).toHaveStyle(SECONDARY_TEXT);
    expect(within(password).getByText("PBKDF2-SHA-256")).toHaveStyle(SECONDARY_TEXT);
    expect(within(password).getByText("First")).not.toHaveStyle(SECONDARY_TEXT);
    expect(within(password).getByRole("button", { name: "Change password" })).toBeVisible();

    const backups = screen.getByRole("region", { name: "Backups" });
    expect(within(backups).queryByRole("button")).not.toBeInTheDocument();
  });
});
