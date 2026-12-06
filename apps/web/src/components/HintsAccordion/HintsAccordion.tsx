import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Heading,
} from "@maroni/components/ui";
import { Hints, type SignPage } from "@maroni/core";

import { useColor } from "../../styles/useColor";

type HintsProps = {
  signPage: SignPage;
};

export const HintsAccordion = ({ signPage }: HintsProps) => {
  const color = useColor();

  const hint = Hints[signPage];
  if (!hint || !hint.header || !hint.description) {
    return null;
  }

  return (
    <Accordion
      width="full"
      marginTop="16px"
      marginBottom="16px"
      allowToggle
      data-testid="hints-accordion"
    >
      <AccordionItem border="none" borderRadius="8px" backgroundColor={color("100")}>
        <Heading>
          <AccordionButton padding="12px" borderRadius="8px">
            <Heading flex="1" textAlign="left" size="md">
              {hint.header}
            </Heading>
            <AccordionIcon />
          </AccordionButton>
        </Heading>
        <AccordionPanel padding="16px">{hint.description}</AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
};
