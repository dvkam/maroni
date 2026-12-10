import packageInfo from "../../package.json";
import { AppVersion } from "./AppVersion";
import { render, screen } from "../mocks/testUtils";

describe("<AppVersion />", () => {
  it("labels the version with the product name", () => {
    render(<AppVersion />);

    expect(screen.getByText(`Maroni v${packageInfo.version}`)).toBeInTheDocument();
  });

  it("shows only the version number when collapsed", () => {
    render(<AppVersion isCollapsed />);

    expect(screen.getByText(packageInfo.version)).toBeInTheDocument();
    expect(screen.queryByText(/Maroni|Umami/)).not.toBeInTheDocument();
  });
});
