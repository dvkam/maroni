import {
  type Account,
  type AccountOperations,
  type ImplicitAccount,
  type Operation,
} from "@maroni/core";
import { CustomError } from "@maroni/utils";

import { useSelectedNetwork } from "./network";
import { useGetToken } from "./tokens";
import { useAppDispatch } from "./useAppDispatch";
import { useAppSelector } from "./useAppSelector";
import { type BatchTemplate, batchTemplatesActions, batchesActions } from "../slices";
import { loadTemplateIntoBatch } from "../thunks/loadTemplateIntoBatch";

export const useBatches = () => {
  const network = useSelectedNetwork();
  const batches = useAppSelector(s => s.batches[network.name]);
  return batches ?? [];
};

export const useClearBatch = () => {
  const dispatch = useAppDispatch();
  const network = useSelectedNetwork();

  return (account: Account) =>
    dispatch(batchesActions.clear({ pkh: account.address.pkh, network }));
};

export const useRemoveBatchItem = () => {
  const dispatch = useAppDispatch();
  const network = useSelectedNetwork();

  return (account: Account, index: number) =>
    dispatch(batchesActions.removeItem({ pkh: account.address.pkh, index, network }));
};

export const useReorderBatchItem = () => {
  const dispatch = useAppDispatch();
  const network = useSelectedNetwork();

  return (account: Account, from: number, to: number) =>
    dispatch(batchesActions.reorderItem({ pkh: account.address.pkh, from, to, network }));
};

export const useUpdateBatchItem = () => {
  const dispatch = useAppDispatch();
  const network = useSelectedNetwork();

  return (account: Account, index: number, operation: Operation) =>
    dispatch(batchesActions.updateItem({ pkh: account.address.pkh, index, operation, network }));
};

export const useDuplicateBatchItem = () => {
  const dispatch = useAppDispatch();
  const network = useSelectedNetwork();

  return (account: Account, index: number) =>
    dispatch(batchesActions.duplicateItem({ pkh: account.address.pkh, index, network }));
};

const NO_TEMPLATES: readonly BatchTemplate[] = [];

/** The templates saved on the selected network. */
export const useBatchTemplates = (): readonly BatchTemplate[] => {
  const network = useSelectedNetwork();
  return useAppSelector(s => s.batchTemplates[network.name]) ?? NO_TEMPLATES;
};

export const useSaveBatchTemplate = () => {
  const dispatch = useAppDispatch();
  const network = useSelectedNetwork();

  return (name: string, operations: readonly Operation[]): BatchTemplate => {
    const trimmedName = name.trim();
    if (trimmedName === "") {
      throw new CustomError("A template needs a name.");
    }
    if (operations.length === 0) {
      throw new CustomError("There is nothing in this batch to save.");
    }
    const template: BatchTemplate = {
      // Only has to differ from the other templates on this device.
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      name: trimmedName,
      createdAt: new Date().toISOString(),
      operations,
    };
    dispatch(batchTemplatesActions.saveTemplate({ template, network }));
    return template;
  };
};

export const useDeleteBatchTemplate = () => {
  const dispatch = useAppDispatch();
  const network = useSelectedNetwork();

  return (id: string) => dispatch(batchTemplatesActions.deleteTemplate({ id, network }));
};

export const useLoadTemplateIntoBatch = () => {
  const getToken = useGetToken();
  const dispatch = useAppDispatch();
  const network = useSelectedNetwork();

  return (id: string, sender: Account, signer: ImplicitAccount) =>
    dispatch(loadTemplateIntoBatch({ id, sender, signer, network, getToken }));
};

/** "1 operation", "3 operations". */
export const operationsText = (count: number) => `${count} operation${count === 1 ? "" : "s"}`;

/** What a cart badge shows: how many accounts have a batch, and how many items in all. */
export const summarizeBatchCart = (
  batches: readonly AccountOperations[]
): { readonly batchCount: number; readonly operationCount: number } => ({
  batchCount: batches.length,
  operationCount: batches.reduce((count, batch) => count + batch.operations.length, 0),
});
