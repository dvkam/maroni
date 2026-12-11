import { render, screen, userEvent } from "../../mocks/testUtils";
import { ReduceMotionCard } from "./ReduceMotionCard";

const reduceMotionOnDevice = () => {
  const withoutPreference = vi.mocked(window.matchMedia).getMockImplementation()!;
  vi.mocked(window.matchMedia).mockImplementation(query =>
    Object.assign(withoutPreference(query), {
      matches: query === "(prefers-reduced-motion: reduce)",
    })
  );
};

describe("<ReduceMotionCard />", () => {
  afterEach(() => {
    delete document.documentElement.dataset["reduceMotion"];
  });

  it("is off by default and turns on and off from its text and from the switch", async () => {
    const user = userEvent.setup();
    render(<ReduceMotionCard />);

    const control = screen.getByRole("switch", { name: "Reduce motion" });
    expect(control).toHaveAccessibleDescription(
      "Replaces sliding and zooming with simple fades. Loading spinners still turn."
    );
    expect(control).not.toBeChecked();
    expect(control).not.toHaveAttribute("aria-disabled", "true");

    await user.click(screen.getByText("Reduce motion"));
    expect(control).toBeChecked();
    expect(document.documentElement).toHaveAttribute("data-reduce-motion", "always");

    await user.click(control);
    expect(control).not.toBeChecked();
    expect(document.documentElement).not.toHaveAttribute("data-reduce-motion");
  });

  it("is on and disabled when the device already reduces motion", async () => {
    const user = userEvent.setup();
    reduceMotionOnDevice();
    render(<ReduceMotionCard />);

    const control = screen.getByRole("switch", { name: "Reduce motion" });
    expect(control).toBeChecked();
    expect(control).toHaveAttribute("aria-disabled", "true");
    expect(control).toHaveAccessibleDescription(
      "Your device is set to reduce motion, so Maroni already does."
    );

    await user.click(screen.getByText("Reduce motion"));
    expect(control).toBeChecked();
    expect(document.documentElement).not.toHaveAttribute("data-reduce-motion");
  });
});
