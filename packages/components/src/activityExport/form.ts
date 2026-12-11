import { type RawPkh } from "@maroni/tezos";

import { type ExportFileFormat } from "./exportFile";
import { type LocalDate, type TimeframePreset, toLocalDate } from "./timeframe";

export type ActivityExportFormValues = {
  accounts: RawPkh[];
  preset: TimeframePreset;
  from: LocalDate;
  to: LocalDate;
  format: ExportFileFormat;
};

/** The accounts the view shows, this year so far, and the CSV with every column. */
export const activityExportDefaults = (
  accounts: readonly RawPkh[],
  today: Date
): ActivityExportFormValues => ({
  accounts: [...accounts],
  preset: "this_year",
  from: `${toLocalDate(today).slice(0, 4)}-01-01`,
  to: toLocalDate(today),
  format: "csv_standard",
});

export const validateExportAccounts = ({
  value,
}: {
  value: readonly RawPkh[];
}): string | undefined => (value.length === 0 ? "Choose at least one account." : undefined);

/** The chosen accounts after one was ticked or unticked, in the order the list shows them. */
export const toggleExportAccount = (
  listed: readonly RawPkh[],
  chosen: readonly RawPkh[],
  account: RawPkh,
  isChosen: boolean
): RawPkh[] => listed.filter(pkh => (pkh === account ? isChosen : chosen.includes(pkh)));
