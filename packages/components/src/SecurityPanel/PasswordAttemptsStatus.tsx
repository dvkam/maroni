import { type PasswordAttempts, formatDuration, readPasswordAttempts } from "@maroni/state";
import { useEffect, useState } from "react";

import { type SecurityClock, systemClock } from "./clock";
import { Box, Text } from "../ui";

const SECOND_MS = 1000;

/** A running wait as a countdown: "14:59", "0:42". Rounded up, like the wait in the messages. */
export const formatCountdown = (remainingMs: number): string => {
  const seconds = Math.max(0, Math.ceil(remainingMs / SECOND_MS));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

const describeCount = (failedCount: number): string => {
  if (failedCount === 0) {
    return "No failed attempts";
  }
  return failedCount === 1 ? "1 failed attempt" : `${failedCount} failed attempts in a row`;
};

const describeNextWait = (nextWait: PasswordAttempts["nextWait"]): string | null => {
  if (nextWait === null) {
    return null;
  }
  const wait = `a wait of ${formatDuration(nextWait.waitMs)}`;
  return nextWait.afterMoreFailures === 1
    ? `The next wrong password starts ${wait}.`
    : `${nextWait.afterMoreFailures} more wrong passwords start ${wait}.`;
};

type Reading = { readonly attempts: PasswordAttempts; readonly atMs: number };

export type PasswordAttemptsStatusProps = {
  /** Text color of the secondary line. */
  mutedColor: string;
  /** Text color of the count once there are wrong passwords. */
  attentionColor: string;
  /** Where the attempts are read from; by default the count every password prompt keeps. */
  read?: (nowMs: number) => Promise<PasswordAttempts>;
  clock?: SecurityClock;
};

/**
 * Where the wrong passwords stand: none, how many in a row, or a running wait that counts down.
 *
 * It reads the count once a second, without recording anything, so a wrong password typed in a
 * dialog opened over it shows up here too. The countdown uses tabular digits and a fixed width so
 * that the text around it stays still while it runs. It is not a live region: announcing every
 * second would drown out everything else, and the current value is read when it is reached.
 */
export const PasswordAttemptsStatus = ({
  mutedColor,
  attentionColor,
  read = readPasswordAttempts,
  clock = systemClock,
}: PasswordAttemptsStatusProps) => {
  const [reading, setReading] = useState<Reading | null>(null);

  useEffect(() => {
    let active = true;
    let latestRequest = 0;
    const refresh = () => {
      latestRequest += 1;
      const request = latestRequest;
      const atMs = clock.now();
      void read(atMs).then(
        attempts => {
          // An older read that settles late must not replace a newer one.
          if (active && request === latestRequest) {
            setReading({ attempts, atMs });
          }
        },
        () => {
          // The count could not be read; what is shown stays until the next second.
        }
      );
    };
    refresh();
    const stop = clock.everySecond(refresh);
    return () => {
      active = false;
      stop();
    };
  }, [clock, read]);

  if (reading === null) {
    // One line's height, so the text below does not move when the first reading arrives.
    return <Box minHeight="22px" data-testid="password-attempts" />;
  }

  const { attempts, atMs } = reading;
  const waitLeftMs = attempts.waitEndsAtMs === null ? 0 : attempts.waitEndsAtMs - atMs;
  const nextWait = describeNextWait(attempts.nextWait);

  return (
    <Box data-testid="password-attempts">
      <Text
        color={attempts.failedCount > 0 ? attentionColor : "inherit"}
        fontWeight="600"
        size="md"
      >
        {describeCount(attempts.failedCount)}
      </Text>
      {attempts.failedCount > 0 && (
        <Text marginTop="2px" color={mutedColor} size="sm">
          {waitLeftMs > 0 ? (
            <>
              Maroni checks passwords again in{" "}
              <Text
                as="span"
                display="inline-block"
                minWidth="5ch"
                role="timer"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {formatCountdown(waitLeftMs)}
              </Text>
            </>
          ) : (
            nextWait
          )}
        </Text>
      )}
    </Box>
  );
};
