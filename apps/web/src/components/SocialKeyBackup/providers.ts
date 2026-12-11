import { type IDP } from "@maroni/social-auth";

type ProviderCopy = {
  /** Mid-sentence name: "Continue with …", "doesn't depend on …". */
  name: string;
  /** The name on its own, as a label: "Google · …", "Email · …". */
  label: string;
  /** Sentence-start form of the sign-in: "… sign-in was closed." */
  signIn: string;
  /** The user's account at the provider: "Google account". */
  account: string;
  /** "A Google window", "An X window". */
  window: string;
};

export const getProviderCopy = (idp: IDP): ProviderCopy => {
  switch (idp) {
    case "google":
      return copy("Google", "A");
    case "facebook":
      return copy("Facebook", "A");
    case "twitter":
      return copy("X", "An");
    case "reddit":
      return copy("Reddit", "A");
    case "apple":
      return copy("Apple", "An");
    case "email":
      return {
        name: "email",
        label: "Email",
        signIn: "Email sign-in",
        account: "email account",
        window: "An email sign-in window",
      };
  }
};

const copy = (name: string, article: "A" | "An"): ProviderCopy => ({
  name,
  label: name,
  signIn: `${name} sign-in`,
  account: `${name} account`,
  window: `${article} ${name} window`,
});
