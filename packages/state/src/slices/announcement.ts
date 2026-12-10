import { type ActionLike, createEmptyAction, createPayloadAction } from "./actionCreator";

type State = {
  html: string;
  seen: boolean;
};

export const announcementInitialState: State = { html: "", seen: true };

export const announcementActions = {
  reset: createEmptyAction("announcements/reset"),
  setCurrent: createPayloadAction<string>("announcements/setCurrent"),
  setSeen: createEmptyAction("announcements/setSeen"),
};

/**
 * We might want to push a notification to our users
 * To do that we need to populate the announcement.html file on GCS
 *
 * The app checks the file once in a while to see if it has changed
 * if it has, it will show the notification to the user
 *
 * Once the user closes the notification, it will not be shown again
 * until we fetch another one
 */
const announcementReducer = (
  state: State = announcementInitialState,
  action: ActionLike
): State => {
  if (announcementActions.reset.match(action)) {
    return announcementInitialState;
  }

  if (announcementActions.setCurrent.match(action)) {
    const payload = action.payload;
    // update the seen state only if the message has changed
    return {
      html: payload,
      seen: payload !== state.html ? false : state.seen,
    };
  }

  if (announcementActions.setSeen.match(action)) {
    return {
      ...state,
      seen: true,
    };
  }

  return state;
};

export const announcementSlice = {
  name: "announcements" as const,
  reducer: announcementReducer,
  actions: announcementActions,
};
