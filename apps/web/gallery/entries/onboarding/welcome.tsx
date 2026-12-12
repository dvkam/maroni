import { Welcome } from "../../../src/views/Welcome";
import { defineEntry } from "../../entry";

// The first screen of a browser with no wallet, with the sign-in providers and the ways to start.
export default defineEntry({
  opens: "page",
  cataloged: false,
  states: {
    default: {
      texts: ["Welcome to Maroni", "Google SSO"],
      render: () => <Welcome />,
    },
  },
});
