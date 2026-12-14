import { type PreflightDisplay, type SecurityFinding } from "@maroni/core";
import { useId } from "react";

import {
  CheckFailed,
  CheckPending,
  FinePrint,
  HEADLINE,
  SEVERITY,
  SeverityIcon,
  Title,
} from "./cardParts";
import { type WhatChangesCheck } from "./whatChangesCheck";
import { Alert, Box, Checkbox, List, ListItem, Text } from "../ui";

const Notices = ({ notices }: { notices: readonly SecurityFinding[] }) => (
  <List spacing="12px">
    {notices.map(notice => (
      <ListItem
        key={`${notice.code}:${notice.detail}`}
        alignItems="flex-start"
        display="flex"
        gap="8px"
      >
        <SeverityIcon severity={notice.severity} />
        <Box minWidth={0}>
          <Text fontWeight="600" size="sm">
            {`${SEVERITY[notice.severity].label}: ${notice.title}`}
          </Text>
          <Text marginTop="2px" overflowWrap="anywhere" size="sm">
            {notice.detail}
          </Text>
        </Box>
      </ListItem>
    ))}
  </List>
);

const BalanceChanges = ({ rows }: { rows: PreflightDisplay["rows"] }) => (
  <List aria-label="Balance changes" spacing="4px">
    {rows.map(row => (
      <ListItem key={row.key} display="flex" gap="8px" justifyContent="space-between">
        <Text size="sm">{row.label}</Text>
        <Text
          color={row.direction === "out" ? "inherit" : "success"}
          fontWeight="600"
          size="sm"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {`${row.amount} ${row.symbol}`}
        </Text>
      </ListItem>
    ))}
  </List>
);

export type WhatChangesCardProps = {
  check: WhatChangesCheck;
  /** Whether the user ticked the acknowledgement; only asked for when signing is not recommended. */
  acknowledged: boolean;
  onAcknowledgedChange: (acknowledged: boolean) => void;
};

/**
 * Shows the result of the checks run before signing: the verdict, what was found, what the check
 * looked at and what it cannot know. When the check recommends against signing, it asks the user
 * to acknowledge the risk; the parent keeps signing disabled until they do (see isSigningGated).
 */
export const WhatChangesCard = ({
  check,
  acknowledged,
  onAcknowledgedChange,
}: WhatChangesCardProps) => {
  const titleId = useId();

  if (
    check.state === "failed" &&
    (check.display === undefined || check.display.verdict === "clear")
  ) {
    return <CheckFailed />;
  }
  if (
    check.state === "pending" &&
    (check.display === undefined || check.display.verdict === "clear")
  ) {
    return <CheckPending />;
  }

  const { display, siteNote } = check;
  if (display === undefined) {
    return <CheckPending />;
  }
  const headline = HEADLINE[display.verdict];
  // The limits of the check, said in every state: a clean result is not a guarantee.
  const finePrint = `${display.disclosure} ${siteNote}`;

  if (display.verdict === "clear") {
    // Nothing to act on: no box, no colour beyond the check mark, nothing to click.
    return (
      <Box
        as="section"
        aria-labelledby={titleId}
        data-testid="what-changes"
        display="flex"
        flexDirection="column"
        gap="6px"
        width="full"
      >
        <Title id={titleId} tone="checked">
          {headline}
        </Title>
        {display.notices.length > 0 && <Notices notices={display.notices} />}
        {display.rows.length > 0 && <BalanceChanges rows={display.rows} />}
        <FinePrint>{finePrint}</FinePrint>
      </Box>
    );
  }

  const isBlocking = display.verdict === "block_recommended";
  return (
    <Box as="section" aria-labelledby={titleId} data-testid="what-changes" width="full">
      <Alert addRole={false} borderRadius="8px" status={isBlocking ? "error" : "warning"}>
        <Box display="flex" flexDirection="column" gap="12px" width="full">
          <Title id={titleId} tone={isBlocking ? "critical" : "warn"}>
            {headline}
          </Title>
          <Notices notices={display.notices} />
          {check.state === "pending" && <FinePrint>Previewing balance changes</FinePrint>}
          {check.state === "failed" && <FinePrint>The balance preview could not finish.</FinePrint>}
          {display.rows.length > 0 && <BalanceChanges rows={display.rows} />}
          {display.requiresAcknowledgement && (
            <Checkbox
              width="full"
              minHeight="44px"
              fontWeight="600"
              isChecked={acknowledged}
              onChange={event => onAcknowledgedChange(event.target.checked)}
            >
              {display.acknowledgementLabel}
            </Checkbox>
          )}
          <FinePrint>{finePrint}</FinePrint>
        </Box>
      </Alert>
    </Box>
  );
};
