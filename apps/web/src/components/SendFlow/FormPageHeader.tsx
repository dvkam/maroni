import { Heading, ModalHeader } from "@maroni/components/ui";

import { ModalCloseButton } from "../CloseButton";

export const FormPageHeader = ({
  title = "Send",
  subTitle: _subTitle,
}: {
  title?: string;
  subTitle?: string;
}) => (
  <ModalHeader>
    <Heading size="xl">{title}</Heading>
    <ModalCloseButton />
  </ModalHeader>
);
