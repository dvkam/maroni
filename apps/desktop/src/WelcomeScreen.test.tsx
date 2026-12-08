import { type MaroniUi, installMaroniUi } from "@maroni/components";

import { fireEvent, render, screen } from "./mocks/testUtils";
import { WelcomeScreen } from "./WelcomeScreen";

describe("<WelcomeScreen />", () => {
  it("displays slider items", () => {
    render(<WelcomeScreen />);
    // The slider library renders the first and the last slides twice
    expect(screen.getAllByTestId("slide-1")).toHaveLength(2);
    expect(screen.getByTestId("slide-2")).toBeInTheDocument();
    expect(screen.getAllByTestId("slide-3")).toHaveLength(2);
  });

  it("catalogs the start button and the terms checkbox it opens", () => {
    installMaroniUi(window);
    const ui = (window as Window & { maroniApi?: MaroniUi }).maroniApi!;
    render(<WelcomeScreen />);

    const start = screen.getByRole("button", { name: "Get started" });
    const startControl = ui.list().find(item => item.label === "Get started");
    expect(start).toHaveAttribute("data-maroni-control-id", startControl?.id);
    expect(ui.target(startControl!.id)).not.toBeNull();
    fireEvent.click(start);

    expect(screen.getByRole("heading", { name: "Accept to Continue" })).toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox");
    const checkboxControl = ui.list().find(item => item.role === "checkbox");
    expect(checkbox).toHaveAttribute("data-maroni-control-id", checkboxControl?.id);
    expect(ui.target(startControl!.id)).toBeNull();
  });
});
