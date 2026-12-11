import { MaroniUiProvider } from "./MaroniUiProvider";
import { type ToastRenderProps, type UseToastOptions, useToast } from "./Toast";
import { fireEvent, render, screen, within } from "../testUtils";

// The text of the elements an element is labelled by: what a screen reader reads as its name.
const labelOf = (element: HTMLElement) =>
  (element.getAttribute("aria-labelledby") ?? "")
    .split(" ")
    .map(id => document.getElementById(id)?.textContent ?? "")
    .join(" ")
    .trim();

const renderOwnLook = ({ title, description }: ToastRenderProps) => (
  <div>
    {title}
    {description}
  </div>
);

const ShowToast = ({ options, hasOwnLook }: { options: UseToastOptions; hasOwnLook: boolean }) => {
  const toast = useToast(hasOwnLook ? { render: renderOwnLook } : {});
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

const showToast = (options: UseToastOptions, hasOwnLook: boolean) => {
  render(
    <MaroniUiProvider>
      <ShowToast hasOwnLook={hasOwnLook} options={options} />
    </MaroniUiProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Show" }));
};

const notifications = () => screen.getByRole("region", { name: "Notifications" });

describe.each([
  { look: "the default look", hasOwnLook: false },
  { look: "a look of the app's own", hasOwnLook: true },
])("A toast in $look", ({ hasOwnLook }) => {
  it("announces an error at once, named by its message", async () => {
    showToast({ description: "Wrong password.", status: "error", duration: null }, hasOwnLook);

    // Base UI announces a toast of high priority through an alert of its own, and hides the
    // toast itself from screen readers until the toasts are focused, so it is not read twice.
    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong password.");
    const toast = within(notifications()).getByRole("alertdialog", { hidden: true });
    expect(labelOf(toast)).toBe("Wrong password.");
  });

  it("leaves anything else to the polite region, named by its title", async () => {
    showToast(
      { title: "Copied", description: "The address is copied.", status: "info", duration: null },
      hasOwnLook
    );

    const toast = await within(notifications()).findByRole("dialog", { name: "Copied" });
    expect(toast).toHaveAccessibleDescription("The address is copied.");
    expect(notifications()).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("is named by its message when it has no title", async () => {
    showToast({ description: "Signed.", status: "success", duration: null }, hasOwnLook);

    expect(await within(notifications()).findByRole("dialog", { name: "Signed." })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
