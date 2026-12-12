import { Box, Button, Center, Heading, Link, Spinner, Text, VStack } from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { useDownloadBackupFile, useImplicitAccounts } from "@maroni/state";
import { Suspense, lazy } from "react";

import { AlertCircleIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { useHasVerifiedAccounts } from "../Onboarding/VerificationFlow";

const LogoutModal = lazy(() =>
  import("../Menu/LogoutModal").then(m => ({ default: m.LogoutModal }))
);

const feedbackEmailBodyTemplate =
  "What is it about? (if a bug report please consider including your account address) %0A PLEASE FILL %0A%0A What is the feedback? %0A PLEASE FILL";

export const ErrorPage = () => {
  const { openWith: openModal } = useDynamicModalContext();
  const color = useColor();
  const saveBackup = useDownloadBackupFile();

  const isLoggedIn = useImplicitAccounts().length > 0;
  const isVerified = useHasVerifiedAccounts();

  return (
    // The card keeps its width where there is room and narrows with a phone's screen; the page is
    // as tall as the part of the window the browser shows, and grows past it rather than cut.
    <Center
      minHeight="var(--maroni-viewport-height)"
      padding={{ base: "24px 12px", md: "60px" }}
      backgroundSize="cover"
    >
      <Box
        width="full"
        maxWidth="480px"
        padding={{ base: "32px 24px", md: "40px" }}
        border="1px"
        borderColor={color("100")}
        borderTopRadius="30px"
        borderBottomRadius="30px"
        backgroundColor={color("white")}
      >
        <VStack spacing={0}>
          <Box marginBottom="16px" color={color("700")}>
            <AlertCircleIcon />
          </Box>
          <Center flexDirection="column" width="full" maxWidth="340px" marginBottom="32px">
            <Heading color={color("700")} lineHeight="26px" size="xl">
              Oops! Something went wrong!
            </Heading>
            <Text
              marginTop="10px"
              color={color("600")}
              lineHeight="18px"
              textAlign="center"
              size="sm"
            >
              Please refresh the page or use one of the following options:
            </Text>
          </Center>

          <VStack width="100%" spacing="16px">
            {isVerified && (
              <Button width="100%" onClick={saveBackup} size="lg" variant="primary">
                Save backup
              </Button>
            )}

            <Button width="full" size="lg" variant="secondary">
              <Link
                width="full"
                _hover={{ textDecoration: "none" }}
                href={`mailto:support@maroni.wtf?subject=Maroni feedback&body=${feedbackEmailBodyTemplate}`}
                rel="noopener noreferrer"
                target="_blank"
              >
                Report error
              </Link>
            </Button>

            {isLoggedIn && (
              <Button
                width="full"
                onClick={() =>
                  openModal(
                    <Suspense fallback=<Spinner />>
                      <LogoutModal />
                    </Suspense>
                  )
                }
                size="lg"
                variant="alert"
              >
                Log out
              </Button>
            )}
          </VStack>
        </VStack>
      </Box>
    </Center>
  );
};
