import { WelcomeScreen } from "../../../src/WelcomeScreen";
import { defineEntry } from "../../entry";

// The first screen of a wallet with no account, before onboarding starts. The app shows it on
// its own, without the side menu.
export default defineEntry({
  opens: "screen",
  cataloged: false,
  states: {
    default: {
      texts: ["Welcome to Maroni", "Get started"],
      render: () => <WelcomeScreen />,
    },
  },
});
