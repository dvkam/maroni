import { Flex, type FlexProps } from "@umami/components/ui";

import { CloseDrawerButton } from "./CloseDrawerButton";

export const DrawerTopButtons = ({
  onClose,
  ...props
}: {
  onClose: () => void;
} & FlexProps) => (
  <Flex justifyContent="flex-end" paddingBottom="30px" cursor="pointer" {...props}>
    <CloseDrawerButton onClose={onClose} />
  </Flex>
);
