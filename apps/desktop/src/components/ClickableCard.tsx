import { Card, CardBody, type CardProps, Flex, Heading } from "@maroni/components/ui";
import { type PropsWithChildren } from "react";

import { ChevronRightIcon } from "../assets/icons";
import colors from "../style/colors";

export const ClickableCard = ({
  onClick,
  children,
  isSelected,
  ...props
}: PropsWithChildren<
  {
    onClick?: (() => void) | undefined;
    isSelected: boolean;
  } & CardProps
>) => (
  <Card
    justifyContent="center"
    height="66px"
    marginBottom="10px"
    padding="24px"
    border="1px solid"
    borderColor={isSelected ? ` ${colors.orangeL}` : "transparent"}
    borderRadius="lg"
    _hover={{ border: `1px solid ${colors.gray[500]}`, bg: colors.gray[800] }}
    {...(onClick ? { cursor: "pointer" } : {})}
    backgroundColor={colors.gray[900]}
    data-maroni-control={onClick ? "Open card" : undefined}
    onClick={onClick}
    {...props}
  >
    <CardBody padding={0}>{children}</CardBody>
  </Card>
);

export const SettingsCardWithDrawerIcon = ({
  left,
  isSelected,
  onClick,
}: {
  left: string;
  isSelected: boolean;
  onClick?: () => void;
}) => (
  <ClickableCard
    data-maroni-control={onClick ? left : undefined}
    isSelected={isSelected}
    onClick={onClick}
  >
    <Flex alignItems="center" height="100%">
      <Flex alignItems="center" justifyContent="space-between" width="100%">
        <Heading size="sm">{left}</Heading>
        <ChevronRightIcon />
      </Flex>
    </Flex>
  </ClickableCard>
);
