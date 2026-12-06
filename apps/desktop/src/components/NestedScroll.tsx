import { Box } from "@maroni/components/ui";
import { type ReactNode } from "react";

export const NestedScroll = (props: { children: ReactNode }) => (
  <Box overflowY="auto" height="100%">
    {props.children}
  </Box>
);
