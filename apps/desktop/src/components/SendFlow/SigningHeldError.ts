import { SIGNING_HELD_BY_CHECK } from "@maroni/components";
import { CustomError } from "@maroni/utils";

/**
 * A dApp operation stopped before it went out: the check before signing recommended against it
 * after the click on Sign. The message says what happened and what to do, whatever the signer.
 */
export class SigningHeldError extends CustomError {
  constructor() {
    super(SIGNING_HELD_BY_CHECK);
    this.name = "SigningHeldError";
  }
}
