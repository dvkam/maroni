/**
 * The send forms' button that queues the operation instead of signing it now. It is a module of
 * its own, and `texts.ts` passes it on, because the send forms load with the signed-in app: a
 * bundler moves a whole module to where it is first needed, and the rest of the batch's words
 * belong with the batch screens, which load later.
 */
export const ADD_TO_BATCH = "Add to batch";
