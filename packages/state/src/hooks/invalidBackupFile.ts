import { CustomError } from "@maroni/utils";

/** What every file that cannot be restored ends in, whatever is wrong with it. */
export const invalidBackupFile = () => new CustomError("Invalid backup file.");
