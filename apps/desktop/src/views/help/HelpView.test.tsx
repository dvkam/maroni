import { HelpView } from "./HelpView";
import { render, screen } from "../../mocks/testUtils";

describe("<HelpView />", () => {
  test("renders cards", () => {
    render(<HelpView />);

    const results = screen.getAllByTestId("help-card");
    expect(results.map(card => card.querySelector("h2")?.textContent)).toEqual([
      "Need Help?",
      "Terms",
    ]);
  });

  test("links the support team to the Maroni support address", () => {
    render(<HelpView />);

    expect(screen.getByRole("link", { name: /Contact our Support Team/ })).toHaveAttribute(
      "href",
      "mailto:support@maroni.wtf"
    );
  });

  test("has no blog or community chat links", () => {
    render(<HelpView />);

    expect(screen.queryByText("Learn More")).not.toBeInTheDocument();
    expect(screen.queryByText("Browse Articles")).not.toBeInTheDocument();
    expect(screen.queryByText("Get in touch with the Community")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual([
      "mailto:support@maroni.wtf",
      "https://umamiwallet.com/tos.html",
      "https://umamiwallet.com/privacypolicy.html",
    ]);
  });
});
