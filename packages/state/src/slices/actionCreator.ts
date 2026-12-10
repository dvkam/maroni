export type ActionLike = {
  readonly type: string;
};

export type EmptyAction<TType extends string = string> = {
  readonly type: TType;
};

export type PayloadAction<TPayload, TType extends string = string> = {
  readonly type: TType;
  readonly payload: TPayload;
};

export type EmptyActionCreator<TType extends string> = {
  (): EmptyAction<TType>;
  readonly type: TType;
  readonly match: (action: unknown) => action is EmptyAction<TType>;
};

export type PayloadActionCreator<TPayload, TType extends string> = {
  (payload: TPayload): PayloadAction<TPayload, TType>;
  readonly type: TType;
  readonly match: (action: unknown) => action is PayloadAction<TPayload, TType>;
};

const hasMatchingType = (action: unknown, type: string): boolean =>
  typeof action === "object" && action !== null && "type" in action && action.type === type;

export const createEmptyAction = <TType extends string>(type: TType): EmptyActionCreator<TType> => {
  const creator = (): EmptyAction<TType> => ({ type });
  creator.type = type;
  creator.match = (action: unknown): action is EmptyAction<TType> => hasMatchingType(action, type);
  return creator;
};

export const createPayloadAction = <TPayload, TType extends string = string>(
  type: TType
): PayloadActionCreator<TPayload, TType> => {
  const creator = (payload: TPayload): PayloadAction<TPayload, TType> => ({ type, payload });
  creator.type = type;
  creator.match = (action: unknown): action is PayloadAction<TPayload, TType> =>
    hasMatchingType(action, type);
  return creator;
};
