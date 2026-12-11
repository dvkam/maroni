import { useDisclosure, useOutsideClick } from "../../ui";
import { type Address, parsePkh } from "@maroni/tezos";
import { type TzktAlias } from "@maroni/tzkt";
import { useCallback, useEffect, useRef, useState } from "react";

import { type AddressPillMode } from "./types";
import { useAddressKind } from "./useAddressKind";

const COPIED_POPOVER_DURATION = 1000;

export const useAddressPill = ({
  rawAddress,
  mode = "default",
}: {
  rawAddress: Address | TzktAlias;
  mode?: AddressPillMode;
}) => {
  let address: Address;
  let addressAlias: string | undefined;

  if ("pkh" in rawAddress && "type" in rawAddress) {
    address = rawAddress;
    addressAlias = undefined;
  } else {
    address = parsePkh(rawAddress.address);
    addressAlias = rawAddress.alias ?? undefined;
  }

  const addressKind = useAddressKind(address);
  const showIcons = mode !== "no_icons";
  const [isMouseHover, setIsMouseHover] = useState(false);
  const { onOpen, onClose: closePopover, isOpen: isPopoverOpen } = useDisclosure();

  // "Copied!" closes itself shortly after it opens. The timer is cleared when the popover closes
  // or the pill unmounts, so it never updates a pill that is gone.
  useEffect(() => {
    if (!isPopoverOpen) {
      return undefined;
    }
    const timer = setTimeout(closePopover, COPIED_POPOVER_DURATION);
    return () => clearTimeout(timer);
  }, [isPopoverOpen, closePopover]);

  const onClick = useCallback(async () => {
    await navigator.clipboard.writeText(address.pkh);
    onOpen();
  }, [onOpen, address.pkh]);

  // Needed to handle styling after contact modal opens
  const elementRef = useRef<HTMLDivElement>(null);
  useOutsideClick({
    ref: elementRef,
    handler: () => setIsMouseHover(false),
  });

  return {
    addressKind,
    addressAlias,
    address,

    isMouseHover,
    setIsMouseHover,

    isPopoverOpen,
    closePopover,

    elementRef,
    showIcons,
    onClick,
  };
};
