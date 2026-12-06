import { type IconProps } from "@maroni/components/ui";

import { OutgoingArrow } from "./OutgoingArrow";

export const IncomingArrow = (props: IconProps) => (
  <OutgoingArrow css={{ rotate: "180deg" }} {...props} />
);
