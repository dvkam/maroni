import { type IconProps } from "@maroni/components/ui";
import { type AddressKind, KNOWN_ADDRESS_TYPES, useDynamicModalContext } from "@maroni/components";
import { useAddressExistsInContacts } from "@maroni/state";
import { memo } from "react";

import { AddContactIcon, XMarkIcon } from "../../assets/icons";
import { UpsertContactModal } from "../UpsertContactModal";

export const RightIcon = memo(
  ({
    addressKind: { type, pkh },
    onRemove,
    ...rest
  }: { addressKind: AddressKind; onRemove?: () => void } & IconProps) => {
    const addressExistsInContacts = useAddressExistsInContacts();
    const { openWith } = useDynamicModalContext();

    if (onRemove) {
      return (
        <XMarkIcon
          cursor="pointer"
          data-maroni-control="Remove address"
          onClick={onRemove}
          {...rest}
        />
      );
    }

    if (KNOWN_ADDRESS_TYPES.includes(type) || addressExistsInContacts(pkh)) {
      return null;
    }

    return (
      <AddContactIcon
        data-testid="add-contact-icon"
        data-maroni-control="Add contact"
        onClick={() => openWith(<UpsertContactModal contact={{ name: "", pkh }} />)}
        {...rest}
      />
    );
  }
);
