import { Button, Flex, Icon, Text } from "@maroni/components/ui";

import { type TMenuItem } from "./types";
import { ChevronRightIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";

export const MenuItem = ({ label, icon, onClick, rightElement, hasArrow, ...props }: TMenuItem) => {
  const color = useColor();

  if (rightElement) {
    return (
      <Flex
        alignItems="center"
        gap="10px"
        width="full"
        height="auto"
        padding="20px"
        color={color("400")}
        cursor="pointer"
        _hover={{ background: color("100") }}
        _last={{ marginTop: "auto" }}
        aria-label={label}
        borderRadius="12px"
        data-group
        data-maroni-control={label}
        onClick={() => void onClick()}
        onKeyDown={e => {
          if (e.target !== e.currentTarget) {
            return;
          }
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            void onClick();
          }
        }}
        role="button"
        tabIndex={0}
      >
        {icon}
        <Text marginRight="auto" color="gray.900" fontWeight="600" size="lg">
          {label}
        </Text>
        <Flex onClick={e => e.stopPropagation()}>{rightElement}</Flex>
      </Flex>
    );
  }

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
