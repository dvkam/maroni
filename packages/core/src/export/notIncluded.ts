/**
 * What the export does not contain, written for the person reading it. The export reads
 * transactions, delegations, originations, reveals, stake, unstake and finalize operations and
 * token transfers; everything else that changes a balance is listed here.
 */
export const NOT_INCLUDED: readonly string[] = [
  "Rewards for baking, attestations and DAL attestations, and other baker rewards (nonce and VDF revelations, reports of double signing).",
  "Rewards that accrue to staked tez. They increase the staked balance without an operation; only stake, unstake and finalize operations are listed.",
  "Slashing and penalties, such as for double baking, double attestation, DAL entrapment or a missed nonce revelation.",
  "Account activations, which credit the balance of fundraiser accounts.",
  "Balance changes made by protocol migrations.",
  "Ticket transfers.",
  "Movements of tokens that the indexer does not record as FA1.2 or FA2 transfers.",
  "Fees, burns and the tez moved or locked by these operations, which are not read at all: register global constant, set deposits limit, update consensus or companion key, increase paid storage, set delegate parameters, drain delegate, transfer ticket, DAL commitment publishing, every smart rollup operation (originate, add messages, cement, publish, refute, execute outbox message, recover bond) and every transaction rollup operation.",
  "Storage and allocation costs of contracts and delegations created on your behalf by another contract you called, for example a collection created through a minting factory.",
];
