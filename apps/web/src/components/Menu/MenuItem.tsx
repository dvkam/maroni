import { Button, Flex, Icon, Switch, Text } from "@maroni/components/ui";
import { useId } from "react";

import styles from "./MenuItem.module.css";
import { type TMenuItem, type TMenuSwitch } from "./types";
import { ChevronRightIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";

export const MenuItem = ({ label, icon, onClick, hasArrow, ...props }: TMenuItem) => {
  const color = useColor();

  return (
    <Button
      alignItems="center"
      gap="10px"
      width="full"
      height="auto"
      padding="20px"
      color={color("400")}
      _last={{ marginTop: "auto" }}
      data-group
      onClick={onClick}
      variant="dropdownOption"
      {...props}
    >
      {icon}
      <Text marginRight="auto" color="gray.900" fontWeight="600" size="lg">
        {label}
      </Text>
      {hasArrow && (
        <Icon
          as={ChevronRightIcon}
          width="24px"
          height="24px"
          color={color("600")}
          _groupHover={{
            visibility: "visible",
          }}
          visibility="hidden"
        />
      )}
    </Button>
  );
};

/**
 * A row that is the label of its switch, so the switch is the row's only tab stop and pressing
 * anywhere on the row toggles it. The switch is named by the label text alone and described by
 * the description.
 */
export const MenuSwitchItem = ({
  label,
  icon,
  description,
  isChecked,
  isDisabled = false,
  onChange,
}: TMenuSwitch) => {
  const color = useColor();
  const labelId = useId();
  const descriptionId = useId();

  return (
    <Switch
      className={styles["switchRow"]}
      gap="10px"
      width="full"
      padding="20px"
      color={color("400")}
      borderRadius="12px"
      _hover={isDisabled ? {} : { background: color("100") }}
      aria-describedby={description === undefined ? undefined : descriptionId}
      aria-labelledby={labelId}
      isChecked={isChecked}
      isDisabled={isDisabled}
      onChange={event => onChange(event.target.checked)}
    >
      {/* The text takes the room that is left, so a long description wraps under the label
          and the icon and the switch keep their size and line up with the other rows. */}
      <Flex flexShrink={0}>{icon}</Flex>
      <Flex flexDirection="column" flex="1" minWidth={0} marginRight="auto">
        <Text id={labelId} color="gray.900" fontWeight="600" size="lg">
          {label}
        </Text>
        {description !== undefined && (
          <Text id={descriptionId} marginTop="4px" color={color("600")} size="sm">
            {description}
          </Text>
        )}
      </Flex>
    </Switch>
  );
};
