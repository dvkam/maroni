/**
 * An error a command throws on purpose to tell its caller why it could not run. Its message
 * reaches callers outside the app; the message of any other error a command throws does not,
 * because it can describe the app's internals.
 */
export class CommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CommandError";
  }
}
