import { useQueryClient } from "@tanstack/react-query";

import { useAppDispatch } from "./useAppDispatch";

export const useResetState = () => {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();

  return () => {
    queryClient.clear();
    dispatch({ type: "RESET_ALL" });
  };
};
