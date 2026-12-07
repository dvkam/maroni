import { useSortedContacts } from "@maroni/state";
import { getButtonByName } from "@maroni/test-utils";

import { AddressBookMenu } from "./AddressBookMenu";
import { renderInDrawer, screen } from "../../../testUtils";

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useSortedContacts: vi.fn(),
}));

describe("<AddressBookMenu />", () => {
  beforeEach(() => {
    vi.mocked(useSortedContacts).mockReturnValue([
      {
        name: "randomName",
        pkh: "randomPkh",
        network: undefined,
      },
    ]);
  });

  it('renders the "More Options" button with the correct aria-label and title', async () => {
    await renderInDrawer(<AddressBookMenu />);
    expect(getButtonByName("More Options")).toBeVisible();
    expect(screen.getByLabelText("More Options")).toBeVisible();
  });
});
