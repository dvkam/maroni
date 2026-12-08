import { Box, Center } from "@maroni/components/ui";
import { type ReactNode } from "react";

import colors from "../style/colors";

type Props = {
  icon: ReactNode;
  size?: string;
  onClick?: () => void;
};

export const CircleIcon = ({ icon, size, onClick = () => {} }: Props) => (
  <Box
    {...(size !== undefined ? { width: size, height: size } : {})}
    margin="auto"
    background={colors.gray[700]}
    borderRadius="full"
    data-maroni-control="Circle icon"
    onClick={onClick}
  >
    <Center height="100%">{icon}</Center>
  </Box>
);
