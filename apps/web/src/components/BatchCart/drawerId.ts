/**
 * The name the cart's drawer is open under, whether the header's batch button or the batch.open
 * command opened it; `window.maroniApi.state().activeModal` reports it. A module of its own, so
 * that the command does not load the button's code to read it.
 */
export const BATCH_CART_DRAWER_ID = "batch-cart";
