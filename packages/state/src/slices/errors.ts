import { type ErrorContext } from "@maroni/utils";

import { type ActionLike, createEmptyAction, createPayloadAction } from "./actionCreator";

type State = ErrorContext[];

const MAX_ERRORS_LEN = 100;

export const errorsInitialState: State = [];

export const errorsActions = {
  reset: createEmptyAction("errors/reset"),
  add: createPayloadAction<ErrorContext>("errors/add"),
};

const errorsReducer = (state: State = errorsInitialState, action: ActionLike): State => {
  if (errorsActions.reset.match(action)) {
    return errorsInitialState;
  }

  if (errorsActions.add.match(action)) {
    const next =
      state.length >= MAX_ERRORS_LEN ? state.slice(state.length - MAX_ERRORS_LEN + 1) : state;
    return [...next, action.payload];
  }

  return state;
};

export const errorsSlice = {
  name: "errors" as const,
  reducer: errorsReducer,
  actions: errorsActions,
};
