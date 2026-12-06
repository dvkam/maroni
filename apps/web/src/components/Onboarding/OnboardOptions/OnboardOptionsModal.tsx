import { ModalBody, ModalContent, ModalHeader } from "@maroni/components/ui";

import { OnboardOptions } from "./OnboardOptions";
import hj from "../../../utils/hotjar";
import { ModalBackButton } from "../../BackButton";
import { ModalCloseButton } from "../../CloseButton";

export const OnboardOptionsModal = () => {
  hj.stateChange("menu/onboardOptionsModal");

  return (
    <ModalContent>
      <ModalHeader margin="0">
        <ModalBackButton />
        <ModalCloseButton />
      </ModalHeader>
      <ModalBody>
        <OnboardOptions />
      </ModalBody>
    </ModalContent>
  );
};
