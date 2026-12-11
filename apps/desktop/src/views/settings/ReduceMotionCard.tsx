import { Card, Flex, Heading, Switch, Text, useReduceMotionSetting } from "@maroni/components/ui";
import { useId } from "react";

import colors from "../../style/colors";

/**
 * The "Reduce motion" setting. The card's text is the switch's label, so pressing it toggles the
 * switch, and the switch is the card's only tab stop.
 */
export const ReduceMotionCard = () => {
  const { label, description, isChecked, isDisabled, setChecked } = useReduceMotionSetting();
  const labelId = useId();
  const descriptionId = useId();

  return (
    <Card
      marginBottom="10px"
      padding="24px"
      border="1px solid transparent"
      borderRadius="lg"
      backgroundColor={colors.gray[900]}
    >
      <Switch
        gap="16px"
        width="full"
        aria-describedby={descriptionId}
        aria-labelledby={labelId}
        isChecked={isChecked}
        isDisabled={isDisabled}
        onChange={event => setChecked(event.target.checked)}
      >
        <Flex flexDirection="column" gap="4px" marginRight="auto">
          <Heading id={labelId} size="sm">
            {label}
          </Heading>
          <Text id={descriptionId} color={colors.gray[400]} size="sm">
            {description}
          </Text>
        </Flex>
      </Switch>
    </Card>
  );
};
