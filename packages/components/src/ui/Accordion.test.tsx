import { Accordion, AccordionButton, AccordionItem, AccordionPanel } from "./Accordion";
import { fireEvent, render, screen, waitFor } from "../testUtils";

// A panel laid out with a display of its own, as the fee and limit fields of a sign page are.
const FlexSection = () => (
  <Accordion allowToggle>
    <AccordionItem>
      <AccordionButton>Advanced</AccordionButton>
      <AccordionPanel gap="16px" display="flex">
        <label>
          Fee
          <input />
        </label>
      </AccordionPanel>
    </AccordionItem>
  </Accordion>
);

// The panel is a region, found whether it is hidden or not.
const advancedPanel = () => screen.getByRole("region", { hidden: true });

describe("<AccordionPanel />", () => {
  // A browser shows an element with the `hidden` attribute when an inline display overrides it,
  // which jsdom does not reproduce: the panel's own style is checked as well as its visibility.
  it("keeps a closed panel hidden, from sight and from assistive technology, whatever display it sets", () => {
    render(<FlexSection />);

    const trigger = screen.getByRole("button", { name: "Advanced" });
    const panel = advancedPanel();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("hidden");
    expect(panel.style.display).toBe("");
    expect(panel).not.toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Fee" })).not.toBeInTheDocument();
  });

  it("shows the panel with its display once opened, and hides it again once closed", async () => {
    render(<FlexSection />);
    const trigger = screen.getByRole("button", { name: "Advanced" });
    const panel = advancedPanel();

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveAttribute("hidden");
    expect(panel.style.display).toBe("flex");
    expect(screen.getByRole("textbox", { name: "Fee" })).toBeVisible();

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(panel).toHaveAttribute("hidden"));
    expect(panel.style.display).toBe("");
    expect(screen.queryByRole("textbox", { name: "Fee" })).not.toBeInTheDocument();
  });
});
