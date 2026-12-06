import { Icon, type IconProps } from "@umami/components/ui";
import { type AddressKind, KNOWN_ADDRESS_TYPES, useDynamicModalContext } from "@umami/components";
import { useAddressExistsInContacts } from "@umami/state";
import { memo } from "react";

import { AddContactIcon } from "../../assets/icons";
import { AddContactModal } from "../AddContactModal";

export const RightIcon = memo(
  ({ addressKind: { type, pkh }, ...rest }: { addressKind: AddressKind } & IconProps) => {
    const addressExistsInContacts = useAddressExistsInContacts();
    const { openWith } = useDynamicModalContext();

    if (KNOWN_ADDRESS_TYPES.includes(type) || addressExistsInContacts(pkh)) {
      return null;
    }

    return (
      <Icon
        as={AddContactIcon}
        data-testid="add-contact-icon"
        data-umami-control="Add contact"
        onClick={() => openWith(<AddContactModal pkh={pkh} />)}
        {...rest}
      />
    );
  }
);
