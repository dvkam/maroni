import { Box, Center } from "@maroni/components/ui";
import { ReactIdenticon } from "@maroni/components";
import { type ImplicitAccount, type SocialAccount } from "@maroni/core";

import {
  EnvelopeIcon,
  FacebookIcon,
  GoogleIcon,
  RedditIcon,
  TwitterIcon,
} from "../../assets/icons";
import { light } from "../../styles/colors";
import { useColor } from "../../styles/useColor";

/**
 * The account's avatar: the identicon of its address, so that two accounts of the same kind look
 * different. A social account's identicon carries its provider's logo at the bottom right.
 *
 * Decorative by default, because the provider is written next to it. Pass `label` where it is not,
 * and it is announced as an image with that name.
 *
 * Draw it inside `AccountTileWrapper`, which the badge is positioned against.
 */
export const AccountTileIcon = ({
  size = 30,
  account,
  label,
}: {
  size?: number;
  account: ImplicitAccount;
  label?: string | undefined;
}) => (
  <Center
    as="span"
    {...(label === undefined ? { "aria-hidden": true } : { "aria-label": label, role: "img" })}
    data-testid="account-avatar"
  >
    <ReactIdenticon background="white" size={size} string={account.address.pkh} />
    {account.type === "social" && <ProviderBadge identiconSize={size} idp={account.idp} />}
  </Center>
);

/** White disc with the provider's logo, ringed so that it stands off the identicon. */
const ProviderBadge = ({
  idp,
  identiconSize,
}: {
  idp: SocialAccount["idp"];
  identiconSize: number;
}) => {
  const color = useColor();
  // 22 px next to the list's 30 px identicon, as in the design; the other sizes scale from it.
  const badge = Math.round(identiconSize * 0.72);
  const logo = `${Math.round(badge * 0.55)}px`;
  const offset = identiconSize < 24 ? "-3px" : "-4px";

  return (
    <Center
      as="span"
      position="absolute"
      right={offset}
      bottom={offset}
      width={`${badge}px`}
      height={`${badge}px`}
      background={light.grey.white}
      borderRadius="full"
      boxShadow={`0 0 0 1.5px ${color("200")}`}
      pointerEvents="none"
      data-testid="provider-badge"
    >
      <ProviderLogo idp={idp} size={logo} />
    </Center>
  );
};

// The Google and Facebook files pad their glyph for 48 px tiles; this crops to the glyph.
const GLYPH_VIEW_BOX = "10 10 28 28";

// The badge is white in both themes, so dark glyphs take the light palette.
const ProviderLogo = ({ idp, size }: { idp: SocialAccount["idp"]; size: string }) => {
  switch (idp) {
    case "google":
      return <GoogleIcon width={size} height={size} viewBox={GLYPH_VIEW_BOX} />;
    case "facebook":
      return <FacebookIcon width={size} height={size} viewBox={GLYPH_VIEW_BOX} />;
    case "twitter":
      return <TwitterIcon width={size} height={size} color={light.grey[900]} />;
    case "reddit":
      return <RedditIcon width={size} height={size} />;
    case "email":
      return <EnvelopeIcon width={size} height={size} color={light.grey[900]} />;
    case "apple":
      return <Box as="span" width={size} height={size} />;
  }
};
