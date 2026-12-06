import { useSortedContacts } from "@umami/state";
import { getButtonByName } from "@umami/test-utils";

import { AddressBookMenu } from "./AddressBookMenu";
import { renderInDrawer, screen } from "../../../testUtils";

vi.mock("@umami/state", async () => ({
  ...await vi.importActual<typeof import("@umami/state")>("@umami/state"),
  useSortedContacts: vi.fn(),
}));

describe("<AddressBookMenu />", () => {
  beforeEach(() => {
    vi.mocked(useSortedContacts).mockReturnValue([
      {
        name: "randomName",
        pkh: "randomPkh",
      },
    ]);
  });

  it('renders the "More Options" button with the correct aria-label and title', async () => {
    await renderInDrawer(<AddressBookMenu />);
    expect(getButtonByName("More Options")).toBeVisible();
    expect(screen.getByLabelText("More Options")).toBeVisible();
  });
});
