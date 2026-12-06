import { Button, type ButtonProps } from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { useCurrentAccount } from "@maroni/state";

import { FormPage as SendTezFormPage } from "../SendFlow/Tez/FormPage";

export const SendButton = (props: ButtonProps) => {
  const { openWith } = useDynamicModalContext();
  const currentAccount = useCurrentAccount()!;

  return (
    <Button
      padding="10px 24px"
      onClick={() => openWith(<SendTezFormPage sender={currentAccount} />)}
      size="lg"
      variant="primary"
      {...props}
    >
      Send
    </Button>
  );
};
