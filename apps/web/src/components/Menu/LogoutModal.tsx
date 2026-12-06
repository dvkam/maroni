import { logout } from "@maroni/state";

import { ANALYTICS_CONSENT_KEY } from "../../utils/analyticsConsent";
import { persistor } from "../../utils/persistor";
import { getRemoveDefaultAccountDescription } from "../AccountSelectorModal/RemoveAccountModal";
import { ConfirmationModal } from "../ConfirmationModal";

export const LogoutModal = () => (
  <ConfirmationModal
    buttonLabel="Log out"
    description={getRemoveDefaultAccountDescription("seedphrase")}
    onSubmit={() => persistor && logout(persistor, [ANALYTICS_CONSENT_KEY])}
    title="Log out"
  />
);
