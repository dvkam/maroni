import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { MaroniStoreProvider, makeStore } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { Text, TouchableOpacity, View } from "react-native";

import { AccountBadge } from "./AccountBadge";
import { Header } from "./Header";
import { HeaderIcon } from "./HeaderIcon";
import { ModalBackButton } from "./ModalBackButton";
import { ModalCloseButton } from "./ModalCloseButton";
import { PersistorLoader } from "./PersistorLoader";
import { SuccessStep } from "./SendFlow/SuccessStep";
import { ModalProvider, useModal } from "../providers/ModalProvider";

const ModalButtonHarness = ({ customBack }: { customBack?: () => void }) => {
  const { showModal } = useModal();
  return (
    <TouchableOpacity
      onPress={() =>
        showModal(
          <View>
            <ModalBackButton {...(customBack !== undefined ? { goBack: customBack } : {})} />
            <ModalCloseButton />
            <Text>Sheet Body</Text>
          </View>
        )
      }
      testID="open-btn"
    >
      <Text>Open</Text>
    </TouchableOpacity>
  );
};

describe("mobile shared components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders AccountBadge, Header, HeaderIcon, and PersistorLoader", async () => {
    const { getByText, getAllByRole } = await render(
      <View>
        <Header />
        <AccountBadge />
        <HeaderIcon />
        <PersistorLoader />
      </View>
    );

    expect(getByText).toBeDefined();
    expect(getAllByRole("button")).toHaveLength(4);
  });

  it("closes modal via ModalCloseButton and ModalBackButton default handler", async () => {
    const { getByTestId, getByText, getAllByRole, queryByText } = await render(
      <ModalProvider>
        <ModalButtonHarness />
      </ModalProvider>
    );

    await fireEvent.press(getByTestId("open-btn"));
    expect(getByText("Sheet Body")).toBeTruthy();

    // First button inside modal is ModalBackButton, second is ModalCloseButton
    const buttons = getAllByRole("button");
    await fireEvent.press(buttons[0]!);
    await waitFor(() => {
      expect(queryByText("Sheet Body")).toBeNull();
    });

    // Re-open and close with ModalCloseButton
    await fireEvent.press(getByTestId("open-btn"));
    expect(getByText("Sheet Body")).toBeTruthy();
    const reopenedButtons = getAllByRole("button");
    await fireEvent.press(reopenedButtons[1]!);
    await waitFor(() => {
      expect(queryByText("Sheet Body")).toBeNull();
    });
  });

  it("invokes custom goBack callback on ModalBackButton without closing modal", async () => {
    const customBack = vi.fn();
    const { getByTestId, getByText, getAllByRole } = await render(
      <ModalProvider>
        <ModalButtonHarness customBack={customBack} />
      </ModalProvider>
    );

    await fireEvent.press(getByTestId("open-btn"));
    const buttons = getAllByRole("button");
    await fireEvent.press(buttons[0]!);

    expect(customBack).toHaveBeenCalledTimes(1);
    expect(getByText("Sheet Body")).toBeTruthy();
  });

  describe("SuccessStep", () => {
    it("does not render content when closed", async () => {
      const store = makeStore();
      const { queryByText } = await render(
        <MaroniStoreProvider store={store}>
          <SuccessStep hash="ooTestHash123" onOpenChange={vi.fn()} open={false} />
        </MaroniStoreProvider>
      );

      expect(queryByText("Operation Submitted")).toBeNull();
    });

    it("navigates to /home on See all Operations and opens TzKT URL on View in TzKT", async () => {
      const push = vi.fn();
      const onOpenChange = vi.fn();
      vi.mocked(useRouter).mockReturnValue({
        push,
        replace: vi.fn(),
        back: vi.fn(),
      } as unknown as ReturnType<typeof useRouter>);
      const store = makeStore();
      const { getByText } = await render(
        <MaroniStoreProvider store={store}>
          <SuccessStep hash="ooTestHash123" onOpenChange={onOpenChange} open />
        </MaroniStoreProvider>
      );

      expect(getByText("Operation Submitted")).toBeTruthy();

      await fireEvent.press(getByText("View in TzKT"));
      expect(Linking.openURL).toHaveBeenCalledWith(`${MAINNET.tzktExplorerUrl}/ooTestHash123`);

      await fireEvent.press(getByText("See all Operations"));
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(push).toHaveBeenCalledWith("/home");
    });
  });
});
