import { type ButtonProps, Text } from "@maroni/components/ui";
import { type RawPkh, formatPkh } from "@maroni/tezos";
import { memo } from "react";

import { FileCopyIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { CopyButton } from "../CopyButton/CopyButton";

export const CopyAddressButton = memo(
  ({
    address,
    fontSize = "14px",
    isLong = false,
    isCopyDisabled = false,
    ...props
  }: {
    address: RawPkh;
    isLong?: boolean | undefined;
    isCopyDisabled?: boolean | undefined;
  } & ButtonProps) => {
    const color = useColor();

    // A whole address is read before it is signed, so where it does not fit on one line it
    // breaks onto the next rather than running past its box.
    return (
      <CopyButton
        left="-8px"
        maxWidth="calc(100% + 8px)"
        height="auto"
        padding="4px 8px"
        fontSize={fontSize}
        textAlign="left"
        whiteSpace="normal"
        aria-label="Copy Address"
        isCopyDisabled={isCopyDisabled}
        variant="ghost"
        {...props}
        value={address}
      >
        <Text minWidth={0} color={color("700")} fontSize="inherit" overflowWrap="anywhere">
          {isLong ? address : formatPkh(address)}
        </Text>
        {isCopyDisabled || <FileCopyIcon color={color("400")} />}
      </CopyButton>
    );
  }
);
