import { Button } from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { type Account } from "@maroni/core";
import { useAsyncActionHandler } from "@maroni/state";

/** Opens the export dialog for the accounts the view shows. */
export const ExportActivityButton = ({ accounts }: { accounts: Account[] }) => {
  const { openWith } = useDynamicModalContext();
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();

  return (
    <Button
      data-testid="export-activity-button"
      isLoading={isLoading}
      onClick={() =>
        handleAsyncAction(async () => {
          // The dialog and the export code are downloaded on the first click, not with the app.
          const { ExportActivityModal } = await import("./ExportActivityModal");
          await openWith(<ExportActivityModal accounts={accounts} />, {
            modalId: "export-activity",
          });
        })
      }
      size="sm"
      variant="auxiliary"
    >
      Export
    </Button>
  );
};
