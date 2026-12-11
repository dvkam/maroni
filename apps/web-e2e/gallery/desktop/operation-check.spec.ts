import { captureSimulationStates } from "../operationCheck";
import { test } from "../test";

test("a dApp operation's check shows that it runs, and says when the node cannot simulate", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  await captureSimulationStates(page, galleryApp, {
    entry: "signing-checks/operation",
    theme: "desktop",
    size: gallerySize,
  });
});
