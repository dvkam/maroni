import { ArrowBackIcon, IconButton } from "@maroni/components/ui";

import colors from "../style/colors";

const backButtonStyle = {
  top: "10px",
  position: "absolute" as const,
  color: colors.gray[400],
  borderRadius: "18px",
  insetStart: "10px",
};

export const ModalBackButton = ({ onClick }: { onClick: () => void }) => (
  <IconButton
    {...backButtonStyle}
    aria-label="Back"
    data-testid="back-button"
    icon=<ArrowBackIcon width="24px" height="20px" />
    onClick={onClick}
    size="sm"
    variant="ghost"
  />
);
