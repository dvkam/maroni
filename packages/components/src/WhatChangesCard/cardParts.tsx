import { type PreflightVerdict, type RiskSeverity } from "@maroni/core";
import { type ReactNode, useId } from "react";

import { Alert, Box, Flex, Heading, Icon, type IconProps, Spinner, Text } from "../ui";

// The parts of the card that operation sign pages show before the check has loaded: its
// pending and failed states. The rest of the card loads with the check.

// Severity is said in words and shown by the icon's shape; the colour only repeats it.
export const SEVERITY: Record<RiskSeverity, { label: string; color: string }> = {
  critical: { label: "High risk", color: "error" },
  warn: { label: "Caution", color: "warning" },
  info: { label: "Note", color: "text.secondary" },
};

export const HEADLINE: Record<PreflightVerdict, string> = {
  clear: "No problems found",
  warn: "Check this before you sign",
  block_recommended: "Signing this is not recommended",
};

export const FAILED_HEADLINE = "This request could not be checked";
const FAILED_TEXT =
  "Maroni couldn't run its checks on this request. You can still sign it, so read it carefully and sign only if you trust the site that asked.";

export const PENDING_HEADLINE = "Checking what this operation does";
const PENDING_TEXT =
  "Maroni is asking the network what this operation would change. You can sign before it finishes.";

// The pending card's height, and the least height of the result on an operation sign page, so
// that the page does not jump when the result replaces it. A result with findings can be taller.
export const OPERATION_CHECK_HEIGHT = "176px";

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

export const SeverityIcon = ({ severity }: { severity: RiskSeverity }) => (
  <Icon {...ICON_PROPS} color={SEVERITY[severity].color}>
    {SEVERITY_SHAPE[severity]}
  </Icon>
);

const CheckedIcon = () => (
  <Icon {...ICON_PROPS} color="success">
    <circle cx="12" cy="12" r="10" />
    <polyline points="8 12 11 15 16 9" />
  </Icon>
);

// In the icon's place while the check runs. The spinner's speed follows the motion setting.
const Working = () => (
  <Flex alignItems="center" justifyContent="center" width="18px" height="18px" flexShrink={0}>
    <Spinner color="text.secondary" aria-hidden label="" size="sm" thickness="2px" />
  </Flex>
);

export const Title = ({
  id,
  tone,
  children,
}: {
  id: string;
  tone: RiskSeverity | "checked" | "working";
  children: string;
}) => (
  <Flex alignItems="center" gap="8px">
    {tone === "checked" ? (
      <CheckedIcon />
    ) : tone === "working" ? (
      <Working />
    ) : (
      <SeverityIcon severity={tone} />
    )}
    <Heading as="h3" id={id} size="sm">
      {children}
    </Heading>
  </Flex>
);

export const FinePrint = ({ children }: { children: ReactNode }) => (
  <Text color="text.secondary" fontSize="13px" lineHeight="1.5">
    {children}
  </Text>
);

/** The card when the check could not run. Signing stays possible. */
export const CheckFailed = () => {
  const titleId = useId();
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
};

// Bars where the balance changes will be, in the text colour at low opacity so that they suit
// light and dark themes. They do not move: the spinner says that something is happening.
const PlaceholderRow = ({ amountWidth }: { amountWidth: string }) => (
  <Flex alignItems="center" justifyContent="space-between" height="21px" aria-hidden>
    <Box width="72px" height="10px" background="currentColor" borderRadius="4px" opacity={0.12} />
    <Box
      width={amountWidth}
      height="10px"
      background="currentColor"
      borderRadius="4px"
      opacity={0.12}
    />
  </Flex>
);

/**
 * The card while the check runs: no verdict and no colour, and the height the result takes, so
 * that the page does not move when it arrives.
 */
export const CheckPending = () => {
  const titleId = useId();
  return (
    <Box
      as="section"
      aria-busy="true"
      aria-labelledby={titleId}
      data-testid="what-changes"
      display="flex"
      flexDirection="column"
      gap="6px"
      width="full"
      height={OPERATION_CHECK_HEIGHT}
      overflow="hidden"
    >
      <Title id={titleId} tone="working">
        {PENDING_HEADLINE}
      </Title>
      <Box display="flex" flexDirection="column" gap="4px">
        <PlaceholderRow amountWidth="96px" />
        <PlaceholderRow amountWidth="64px" />
        <PlaceholderRow amountWidth="80px" />
      </Box>
      <FinePrint>{PENDING_TEXT}</FinePrint>
    </Box>
  );
};
