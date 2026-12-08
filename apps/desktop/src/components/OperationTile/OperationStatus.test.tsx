import { type QueryClient } from "@tanstack/react-query";
import { type MaroniStore, makeQueryClient, makeStore, setLatestBlockData } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { OperationStatus } from "./OperationStatus";
import { render, screen } from "../../mocks/testUtils";

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("<OperationStatus />", () => {
  it("renders a checkmark if the operation is applied and the block is finalised", () => {
    setLatestBlockData(queryClient, MAINNET, { level: 2, cycle: 2 });
    render(<OperationStatus level={0} status="applied" />, { store, queryClient });

    expect(screen.getByTestId("checkmark")).toBeInTheDocument();
    expect(screen.queryByTestId("hourglass")).not.toBeInTheDocument();
    expect(screen.queryByTestId("crossed-circle")).not.toBeInTheDocument();
  });

  it("renders an hourglass if the operation is applied but the block has not been finalised yet", () => {
    render(<OperationStatus level={0} status="applied" />, { store, queryClient });

    expect(screen.queryByTestId("checkmark")).not.toBeInTheDocument();
    expect(screen.getByTestId("hourglass")).toBeInTheDocument();
    expect(screen.queryByTestId("crossed-circle")).not.toBeInTheDocument();
  });

  it.each(["failed", "backtracked", "skipped"])(
    "renders a crossed circle if the operation has status: %s",
    status => {
      setLatestBlockData(queryClient, MAINNET, { level: 2, cycle: 0 });
      render(<OperationStatus level={0} status={status} />, { store, queryClient });

      expect(screen.queryByTestId("checkmark")).not.toBeInTheDocument();
      expect(screen.queryByTestId("hourglass")).not.toBeInTheDocument();
      expect(screen.getByTestId("crossed-circle")).toBeInTheDocument();
    }
  );
});
