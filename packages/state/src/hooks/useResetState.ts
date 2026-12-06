import { useQueryClient } from "@tanstack/react-query";

import { useAppDispatch } from "./useAppDispatch";
import { clearPersistedQueryCache } from "../queries/persistence";

export const useResetState = () => {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();

  return () => {
    queryClient.clear();
    void clearPersistedQueryCache(queryClient);
    dispatch({ type: "RESET_ALL" });
  };
};
