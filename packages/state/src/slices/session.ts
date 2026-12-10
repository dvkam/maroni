import { type ActionLike, createPayloadAction } from "./actionCreator";

type SessionState = {
  hasSession: boolean;
};

const initialState: SessionState = {
  hasSession: false,
};

export const setHasSession = createPayloadAction<boolean>("session/setHasSession");

const sessionReducer = (state: SessionState = initialState, action: ActionLike): SessionState => {
  if (setHasSession.match(action)) {
    return {
      ...state,
      hasSession: action.payload,
    };
  }

  return state;
};

export const sessionSlice = {
  name: "session" as const,
  reducer: sessionReducer,
  actions: { setHasSession },
};
