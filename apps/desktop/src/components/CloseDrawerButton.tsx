import { Button } from "@maroni/components/ui";

import { ExitArrowIcon } from "../assets/icons";

export const CloseDrawerButton = ({ onClose }: { onClose: () => void }) => (
  <Button
    minWidth="24px"
    padding="0"
    data-testid="close-drawer-button"
    onClick={onClose}
    variant="CTAWithIcon"
  >
    <ExitArrowIcon stroke="currentcolor" />
  </Button>
);
