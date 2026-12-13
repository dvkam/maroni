import {
  getRemoveDefaultAccountDescription,
  handleRemoveDefaultAccount,
} from "../AccountSelectorModal/RemoveAccountModal";
import { ConfirmationModal } from "../ConfirmationModal";

export const LogoutModal = () => (
  <ConfirmationModal
    buttonLabel="Log out"
    description={getRemoveDefaultAccountDescription("seedphrase")}
    onSubmit={handleRemoveDefaultAccount}
    title="Log out"
  />
);
