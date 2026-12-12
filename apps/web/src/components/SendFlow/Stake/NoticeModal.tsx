import {
  Button,
  Center,
  Checkbox,
  Heading,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { type Account } from "@maroni/core";
import { useState } from "react";

import { FormPage } from "./FormPage";
import { StubIcon as WarningIcon } from "../../../assets/icons";
import { useColor } from "../../../styles/useColor";

export const NoticeModal = ({ account }: { account: Account }) => {
  const { openWith } = useDynamicModalContext();
  const [consent, setConsent] = useState(false);
  const color = useColor();

  return (
    <ModalContent>
      <ModalHeader>
        <ModalCloseButton />
        <Center flexDirection="column" gap="16px">
          <WarningIcon width="24px" height="24px" stroke={color("450")} />
          <Heading>Disclaimer</Heading>
        </Center>
      </ModalHeader>
      <ModalBody>
        <Center flexDirection="column" gap="32px">
          <Text
            width="full"
            maxWidth="340px"
            marginTop="10px"
            color={color("400")}
            textAlign="center"
            size="sm"
          >
            Staked balances are locked in your account until they are manually unstaked and
            finalized. You need to wait 4 cycles to finalize after an unstake.
          </Text>

          <Text width="full" maxWidth="340px" color={color("400")} textAlign="center" size="sm">
            Staked funds are at risk. You might lose a portion of your stake if the chosen baker is
            slashed for not following Tezos consensus mechanism rules.
          </Text>

          {/* The text takes the colour of the dialog behind the panel, which reads on the
              panel's colour in both themes. */}
          <Checkbox
            width="100%"
            color={color("white")}
            fontWeight={600}
            background={color("600")}
            borderRadius="8px"
            isChecked={consent}
            onChange={event => setConsent(event.target.checked)}
            paddingX="50px"
            paddingY="25px"
          >
            I understand and accept the risks.
          </Checkbox>

          <Button
            width="100%"
            isDisabled={!consent}
            onClick={() => openWith(<FormPage sender={account} />)}
            size="lg"
          >
            Continue
          </Button>
        </Center>
      </ModalBody>
    </ModalContent>
  );
};
