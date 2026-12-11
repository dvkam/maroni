import { type AppDispatch } from "../store";
import { useMaroniStore } from "../storeContext";

export const useAppDispatch = (): AppDispatch => useMaroniStore().dispatch;
