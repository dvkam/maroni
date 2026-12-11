import { type SecurityFact } from "@maroni/state";
import { type ReactNode, useId } from "react";

import { Box, Flex, Heading, List, ListItem, Text } from "../ui";

export type SecurityGroup = {
  readonly title: string;
  readonly facts: readonly SecurityFact[];
  /** Shown between the title and the statements, such as the state of the wrong passwords. */
  readonly status?: ReactNode;
  /** Buttons that open the app's existing flows for what the statements are about. */
  readonly actions?: ReactNode;
};

export type SecurityPanelProps = {
  groups: readonly SecurityGroup[];
  /** Text color of the explanations and the technical details, which each app sets for its theme. */
  mutedColor: string;
};

// Explanations are read, not scanned: the line is kept to a readable length.
const READING_WIDTH = "65ch";

const Fact = ({ fact, mutedColor }: { fact: SecurityFact; mutedColor: string }) => (
  <ListItem>
    <Text fontWeight="600" size="sm">
      {fact.title}
    </Text>
    <Text maxWidth={READING_WIDTH} marginTop="4px" color={mutedColor} lineHeight="1.5" size="sm">
      {fact.text}
    </Text>
    {fact.detail !== undefined && (
      <Text
        maxWidth={READING_WIDTH}
        marginTop="4px"
        color={mutedColor}
        fontSize="13px"
        lineHeight="1.5"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {fact.detail}
      </Text>
    )}
  </ListItem>
);

const Group = ({ group, mutedColor }: { group: SecurityGroup; mutedColor: string }) => {
  const titleId = useId();
  return (
    <Box as="section" aria-labelledby={titleId}>
      <Heading as="h3" id={titleId} size="md" style={{ textWrap: "balance" }}>
        {group.title}
      </Heading>
      {group.status !== undefined && <Box marginTop="12px">{group.status}</Box>}
      <List marginTop="12px" spacing="16px">
        {group.facts.map(fact => (
          <Fact key={fact.title} fact={fact} mutedColor={mutedColor} />
        ))}
      </List>
      {group.actions !== undefined && (
        <Flex flexWrap="wrap" gap="8px" marginTop="16px">
          {group.actions}
        </Flex>
      )}
    </Box>
  );
};

/**
 * Says how the wallet is protected on this device, in short titled statements grouped by topic.
 * Each app passes its own statements: the same words where the two apps work alike, its own where
 * they differ. It only describes; its buttons open flows the app already has.
 */
export const SecurityPanel = ({ groups, mutedColor }: SecurityPanelProps) => (
  <Flex flexDirection="column" gap="32px" data-testid="security-panel">
    {groups.map(group => (
      <Group key={group.title} group={group} mutedColor={mutedColor} />
    ))}
  </Flex>
);
