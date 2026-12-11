import { Icon, IconButton } from "@maroni/components/ui";
import { useDynamicDrawerContext } from "@maroni/components";
import { summarizeBatchCart, useAsyncActionHandler, useBatches } from "@maroni/state";

import styles from "./BatchCartButton.module.css";
import { LayersIcon } from "../../assets/icons";

/** "1 operation", "3 operations". */
export const operationsText = (count: number) => `${count} operation${count === 1 ? "" : "s"}`;

// Two digits fit the badge; a longer batch still reads as large.
const badgeText = (count: number) => (count > 99 ? "99+" : String(count));

/**
 * Opens the batch of the selected network and shows how many operations it holds. The cart
 * itself is downloaded on the first click, not with the app.
 */
export const BatchCartButton = () => {
  const { openWith } = useDynamicDrawerContext();
  const { handleAsyncAction } = useAsyncActionHandler();
  const { operationCount } = summarizeBatchCart(useBatches());

  return (
    <div className={styles["wrapper"]}>
      <IconButton
        width="44px"
        minWidth="44px"
        height="44px"
        padding="0"
        aria-label={`Batch, ${operationCount === 0 ? "empty" : operationsText(operationCount)}`}
        icon=<Icon as={LayersIcon} boxSize="20px" />
        isRound
        onClick={() =>
          handleAsyncAction(async () => {
            const { BatchCart } = await import("./BatchCart");
            await openWith(<BatchCart />);
          })
        }
        variant="iconButtonSolid"
      />
      {operationCount > 0 && (
        // The button's name already says the count.
        <span className={styles["count"]} aria-hidden="true" data-testid="batch-count">
          {badgeText(operationCount)}
        </span>
      )}
    </div>
  );
};
