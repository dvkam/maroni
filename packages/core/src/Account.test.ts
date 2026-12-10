import { getSignInIdentity } from "./Account";

describe("getSignInIdentity", () => {
  it.each([
    [
      "the email when there is one",
      { email: "dana.k@example.com", name: "Dana K" },
      "dana.k@example.com",
    ],
    ["the name when there is no email", { email: "", name: "dana_makes" }, "dana_makes"],
    ["the name when the email is missing", { name: "Dana K" }, "Dana K"],
    ["trimmed values", { email: "  dana@example.com\n", name: "Dana" }, "dana@example.com"],
    ["nothing when both are blank", { email: " ", name: "" }, undefined],
    ["nothing when both are missing", {}, undefined],
  ])("returns %s", (_, credentials, expected) => {
    expect(getSignInIdentity(credentials)).toBe(expected);
  });
});
