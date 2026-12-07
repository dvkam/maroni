import {
  Button,
  Center,
  Flex,
  FormControl,
  FormErrorMessage,
  Icon,
  Input,
  Text,
} from "@maroni/components/ui";
import { useDynamicModalContext, useMultiForm } from "@maroni/components";
import { type SocialAccount } from "@maroni/core";
import {
  NONCE_NAME,
  parseBackupFile,
  restoreBackupFile,
  useAsyncActionHandler,
  useLoginToWallet,
} from "@maroni/state";
import { useEffect, useState } from "react";
import { Controller, FormProvider, useWatch } from "react-hook-form";

import { CheckmarkIcon, CloseIcon, FileUploadIcon } from "../../../assets/icons";
import { useColor } from "../../../styles/useColor";
import { trackOnboardingEvent, trackSuccessfulConnection } from "../../../utils/analytics";
import { setupPersistence } from "../../../utils/store";
import { MasterPasswordModal } from "../../MasterPasswordModal";

type BackupRead = { file: File; parsed: ReturnType<typeof parseBackupFile> | null };

export const ImportBackupTab = () => {
  const color = useColor();
  const [backupRead, setBackupRead] = useState<BackupRead | null>(null);

  const { openWith, onClose } = useDynamicModalContext();
  const { handleAsyncAction } = useAsyncActionHandler();

  const form = useMultiForm<{
    file?: FileList;
  }>({
    mode: "all",
  });
  const {
    formState: { errors },
    handleSubmit,
  } = form;

  const file = useWatch({ control: form.control, name: "file" })?.[0];
  const selectedRead = backupRead?.file === file ? backupRead : null;
  const parsedBackup = selectedRead?.parsed ?? null;
  const uploadError = selectedRead?.parsed === null ? "Invalid backup file." : undefined;
  const fileError = errors.file?.message ?? uploadError;
  const defaultAccount = parsedBackup?.defaultAccount ?? null;

  const restoreAuthenticatedBackup = (key: string) => {
    if (parsedBackup === null) {
      return;
    }
    restoreBackupFile(parsedBackup.backup, () => {
      const previousNonce = sessionStorage.getItem(NONCE_NAME);
      try {
        sessionStorage.removeItem(NONCE_NAME);
        if (!setupPersistence(key)) {
          throw new Error("Could not initialize the restored wallet.");
        }
      } catch (error) {
        if (previousNonce === null) {
          sessionStorage.removeItem(NONCE_NAME);
        } else {
          sessionStorage.setItem(NONCE_NAME, previousNonce);
        }
        throw error;
      }
    });
    onClose();
    trackSuccessfulConnection("onboarding", "restore_from_backup");
  };
  const { isLoading, handleLogin } = useLoginToWallet(defaultAccount, restoreAuthenticatedBackup);

  useEffect(() => {
    if (file === undefined) {
      return undefined;
    }
    let active = true;
    const readBackup = async () => {
      let parsed: BackupRead["parsed"] = null;
      try {
        parsed = parseBackupFile(await file.text());
      } catch {
        // The user can retry with a different file from the same form.
      }
      if (active) {
        setBackupRead({ file, parsed });
      }
    };
    void readBackup();
    return () => {
      active = false;
    };
  }, [file]);

  const onSubmit = async (password?: string) =>
    handleAsyncAction(async () => {
      if (parsedBackup === null) {
        return;
      }

      trackOnboardingEvent("proceed_with_backup");

      if (parsedBackup.defaultAccount.type === "social") {
        await handleLogin<SocialAccount>()();
      } else if (parsedBackup.defaultAccount.type === "ledger") {
        throw new Error("This Ledger backup could not be unlocked in the web wallet.");
      } else {
        await handleLogin()(parsedBackup.credentials, { password: password ?? "" });
      }
    });

  return (
    <FormProvider {...form}>
      <form
        onSubmit={handleSubmit(async () => {
          if (parsedBackup === null) {
            return;
          }
          await openWith(
            <MasterPasswordModal
              defaultAccount={defaultAccount}
              isLoading={isLoading}
              onSubmit={onSubmit}
            />
          );
        })}
      >
        <Flex flexDirection="column" gap="24px">
          <FormControl
            borderY="1px solid"
            borderTopColor={color("100")}
            borderBottomColor={color("100")}
            isInvalid={fileError !== undefined}
          >
            {file !== undefined ? (
              <>
                {uploadError === undefined && (
                  <Center gap="10px" height="72px">
                    <Text color={color("black")} fontWeight="600" size="xl">
                      {parsedBackup ? "Upload complete" : "Reading backup"}
                    </Text>
                    {parsedBackup && <Icon as={CheckmarkIcon} color={color("green")} />}
                  </Center>
                )}
                <Button
                  width="full"
                  fontSize="14px"
                  fontWeight="400"
                  border="none"
                  borderRadius="0"
                  onClick={() => {
                    setBackupRead(null);
                    form.setValue("file", undefined);
                  }}
                  rightIcon=<Icon as={CloseIcon} color={color("400")} />
                >
                  {file.name}
                </Button>
              </>
            ) : (
              <Button
                width="full"
                height="72px"
                borderRadius="0"
                _hover={{
                  bg: color("100"),
                }}
                onClick={() => {
                  document.getElementById("backup-file-input")?.click();
                }}
                rightIcon=<Icon as={FileUploadIcon} color={color("400")} />
                variant="ghost"
              >
                Choose file
              </Button>
            )}

            <Controller
              control={form.control}
              name="file"
              render={({ field: { onChange, value } }) => (
                <Input
                  key={value ? "has-file" : "no-file"}
                  display="none"
                  accept=".json,application/JSON"
                  data-testid="file-input"
                  id="backup-file-input"
                  onChange={e => onChange(e.target.files)}
                  type="file"
                  variant="unstyled"
                />
              )}
            />
            {fileError !== undefined && <FormErrorMessage>{fileError}</FormErrorMessage>}
          </FormControl>
          <Button width="full" isDisabled={parsedBackup === null} type="submit" variant="primary">
            Next
          </Button>
        </Flex>
      </form>
    </FormProvider>
  );
};
