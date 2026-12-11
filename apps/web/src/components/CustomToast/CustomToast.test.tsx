import { type UseToastOptions } from "@maroni/components/ui";
import type * as MaroniUi from "@maroni/components/ui";

import { CustomToast } from "./CustomToast";
import { render, screen, userEvent, within } from "../../testUtils";

// The tests of the app replace toasts with a mock; these use the real ones.
const { MaroniUiProvider, useToast } =
  await vi.importActual<typeof MaroniUi>("@maroni/components/ui");

const ShowToast = ({ options }: { options: UseToastOptions }) => {
  const toast = useToast({ render: CustomToast });
  return (
    <button
      onClick={() => {
        toast(options);
      }}
      type="button"
    >
      Show
    </button>
  );
};

const showToast = async (options: UseToastOptions) => {
  render(
    <MaroniUiProvider appTheme="web">
      <ShowToast options={options} />
    </MaroniUiProvider>
  );
  await userEvent.click(screen.getByRole("button", { name: "Show" }));
};

const notifications = () => screen.getByRole("region", { name: "Notifications" });

describe("<CustomToast />", () => {
  it("announces an error as an alert and is named by its message", async () => {
    await showToast({ description: "Wrong password.", status: "error", isClosable: true });

    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong password.");
    const toast = within(notifications()).getByRole("alertdialog", { hidden: true });
    const labelId = toast.getAttribute("aria-labelledby");
    expect(labelId && document.getElementById(labelId)).toHaveTextContent("Wrong password.");
  });

  it("leaves a success to the polite region, named by its title", async () => {
    await showToast({
      title: "Operation submitted",
      description: "opHash",
      status: "success",
      isClosable: true,
    });

    const toast = await within(notifications()).findByRole("dialog", {
      name: "Operation submitted",
    });
    expect(toast).toHaveAccessibleDescription("opHash");
    expect(notifications()).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
