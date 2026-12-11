import {
  type PreflightDisplay,
  type PreflightVerdict,
  type RiskSeverity,
  type SecurityFinding,
} from "@maroni/core";
import { type ReactNode, useId } from "react";

import { type WhatChangesCheck } from "./checkMessageToSign";
import {
  Alert,
  Box,
  Checkbox,
  Flex,
  Heading,
  Icon,
  type IconProps,
  List,
  ListItem,
  Text,
} from "../ui";

// Severity is said in words and shown by the icon's shape; the colour only repeats it.
const SEVERITY: Record<RiskSeverity, { label: string; color: string }> = {
  critical: { label: "High risk", color: "red" },
  warn: { label: "Caution", color: "orange" },
  info: { label: "Note", color: "gray.600" },
};

const HEADLINE: Record<PreflightVerdict, string> = {
  clear: "No problems found",
  warn: "Check this before you sign",
  block_recommended: "Signing this is not recommended",
};

const FAILED_HEADLINE = "This request could not be checked";
const FAILED_TEXT =
  "Maroni couldn't run its checks on this request. You can still sign it, so read it carefully and sign only if you trust the site that asked.";

const ICON_PROPS = {
  width: "18px",
  height: "18px",
  flexShrink: 0,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const satisfies IconProps;

// An octagon for high risk, a triangle for caution, a circle for a note: told apart by shape.
const SEVERITY_SHAPE: Record<RiskSeverity, ReactNode> = {
  critical: (
    <>
      <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" />
      <line x1="12" x2="12" y1="8" y2="12" />
      <line x1="12" x2="12.01" y1="16" y2="16" />
    </>
  ),
  warn: (
    <>
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" x2="12" y1="9" y2="13" />
      <line x1="12" x2="12.01" y1="17" y2="17" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" x2="12" y1="16" y2="12" />
      <line x1="12" x2="12.01" y1="8" y2="8" />
    </>
  ),
};

const SeverityIcon = ({ severity }: { severity: RiskSeverity }) => (
  <Icon {...ICON_PROPS} color={SEVERITY[severity].color}>
    {SEVERITY_SHAPE[severity]}
  </Icon>
);

const CheckedIcon = () => (
  <Icon {...ICON_PROPS} color="green">
    <circle cx="12" cy="12" r="10" />
    <polyline points="8 12 11 15 16 9" />
  </Icon>
);

const Title = ({
  id,
  tone,
  children,
}: {
  id: string;
  tone: RiskSeverity | "checked";
  children: string;
}) => (
  <Flex alignItems="center" gap="8px">
    {tone === "checked" ? <CheckedIcon /> : <SeverityIcon severity={tone} />}
    <Heading as="h3" id={id} size="sm">
      {children}
    </Heading>
  </Flex>
);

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
        <Text size="sm">{row.direction === "out" ? "You send" : "You receive"}</Text>
        <Text
          color={row.direction === "out" ? "inherit" : "green"}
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

// The limits of the check, said in every state: a clean result is not a guarantee.
const FinePrint = ({ children }: { children: ReactNode }) => (
  <Text color="gray.600" fontSize="13px" lineHeight="1.5">
    {children}
  </Text>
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

  if (check.state === "failed") {
    return (
      <Box as="section" aria-labelledby={titleId} data-testid="what-changes" width="full">
        <Alert addRole={false} borderRadius="8px" status="warning">
          <Box display="flex" flexDirection="column" gap="8px" width="full">
            <Title id={titleId} tone="warn">
              {FAILED_HEADLINE}
            </Title>
            <Text size="sm">{FAILED_TEXT}</Text>
          </Box>
        </Alert>
      </Box>
    );
  }

  const { display, siteNote } = check;
  const headline = HEADLINE[display.verdict];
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
