import {
  Center,
  Heading,
  Icon,
  ModalBody,
  ModalContent,
  ModalHeader,
  TabPanel,
  TabPanels,
  Tabs,
} from "@maroni/components/ui";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useImplicitAccounts } from "@maroni/state";

import { ImportBackupTab } from "./ImportBackupTab";
import { LedgerTab } from "./LedgerTab";
import { SecretKeyTab } from "./SecretKeyTab";
import { SeedPhraseTab } from "./SeedPhraseTab";
import { LoginIcon } from "../../../assets/icons";
import { useColor } from "../../../styles/useColor";
import hj from "../../../utils/hotjar";
import { ModalBackButton } from "../../BackButton";
import { ModalCloseButton } from "../../CloseButton";
import { TabSwitch } from "../../TabSwitch/TabSwitch";

const BEFORE_ONBOARDING_OPTIONS = ["Seed phrase", "Secret key", "Backup"];
const AFTER_ONBOARDING_OPTIONS = ["Seed phrase", "Secret key", "Ledger"];

export const ImportWallet = () => {
  const color = useColor();
  const { importWalletTab } = useSearch({ from: "__root__" });
  const navigate = useNavigate();
  const hasOnboarded = useImplicitAccounts().length > 0;

  hj.stateChange("importWallet");

  const handleTabChange = (index: number) => {
    void navigate({
      to: ".",
      search: prev => ({ ...prev, importWalletTab: index }),
    });
  };

  const currentTab = importWalletTab ?? 0;

  return (
    <ModalContent>
      <ModalHeader>
        <ModalBackButton />
        <ModalCloseButton />
        <Center flexDirection="row" gap="16px">
          <Icon as={LoginIcon} width="24px" height="24px" color={color("400")} />
          <Heading size="xl">Import wallet</Heading>
        </Center>
      </ModalHeader>

      <ModalBody>
        <Tabs index={currentTab} isLazy onChange={handleTabChange} variant="onboarding">
          <TabSwitch
            options={hasOnboarded ? AFTER_ONBOARDING_OPTIONS : BEFORE_ONBOARDING_OPTIONS}
          />

          <TabPanels padding="20px 0 0 0">
            <TabPanel index={0}>
              <SeedPhraseTab />
            </TabPanel>

            <TabPanel index={1}>
              <SecretKeyTab />
            </TabPanel>

            {!hasOnboarded && (
              <TabPanel index={2}>
                <ImportBackupTab />
              </TabPanel>
            )}

            {hasOnboarded && (
              <TabPanel index={2}>
                <LedgerTab />
              </TabPanel>
            )}
          </TabPanels>
        </Tabs>
      </ModalBody>
    </ModalContent>
  );
};
