import { type IDP } from "@maroni/social-auth";

type ProviderCopy = {
  /** Mid-sentence name: "Continue with …", "doesn't depend on …". */
  name: string;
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
        signIn: "Email sign-in",
        account: "email account",
        window: "An email sign-in window",
      };
  }
};

const copy = (name: string, article: "A" | "An"): ProviderCopy => ({
  name,
  signIn: `${name} sign-in`,
  account: `${name} account`,
  window: `${article} ${name} window`,
});

/**
 * The provider identity to show for an account. Maroni stores no email for social accounts; the
 * label starts out as the email, so use it when it still looks like one.
 */
export const getAccountIdentity = (label: string) => (label.includes("@") ? label : undefined);
