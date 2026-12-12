import { Button, Text } from "@maroni/components/ui";
import { batchCartTexts, useDynamicModalContext } from "@maroni/components";

import { CSVFileUploadForm } from "./CSVFileUploadForm";
import { FileArrowDownIcon } from "../../assets/icons";

/** Opens the import of a CSV file. `describedBy` names the text that states the format. */
export const CSVFileUploader = ({ describedBy }: { describedBy?: string }) => {
  const { openWith } = useDynamicModalContext();
  return (
    <Button
      aria-describedby={describedBy}
      data-batch-import=""
      onClick={() => openWith(<CSVFileUploadForm />)}
      variant="CTAWithIcon"
    >
      <Text marginRight="4px" size="sm">
        {batchCartTexts.IMPORT_CSV_LABEL}
      </Text>
      <FileArrowDownIcon stroke="currentcolor" aria-hidden="true" />
    </Button>
  );
};
