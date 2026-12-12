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
import {
  getFieldErrorMessage,
  useAppForm,
  useDynamicModalContext,
  useFormSelector,
  useMultiFormStore,
} from "@maroni/components";
import { type SocialAccount } from "@maroni/core";
import {
  type CheckPassword,
  parseBackupFile,
  prepareWebBackup,
  reloadWithBackup,
  useAsyncActionHandler,
  useLoginToWallet,
} from "@maroni/state";
import { useEffect, useState } from "react";

import { CheckmarkIcon, CloseIcon, FileUploadIcon } from "../../../assets/icons";
import { useColor } from "../../../styles/useColor";
import { trackOnboardingEvent, trackSuccessfulConnection } from "../../../utils/analytics";
import { persistor } from "../../../utils/persistor";
import { reloadWithSession } from "../../../utils/sessionExpiry";
import { MasterPasswordModal } from "../../MasterPasswordModal";

type BackupRead = { file: File; parsed: ReturnType<typeof parseBackupFile> | null };

type BackupFormValues = {
  file: FileList | null;
};

export const ImportBackupTab = () => {
  const color = useColor();
  const [backupRead, setBackupRead] = useState<BackupRead | null>(null);

  const { openWith } = useDynamicModalContext();
  const { handleAsyncAction } = useAsyncActionHandler();
  const draft = useMultiFormStore();

  const form = useAppForm({
    defaultValues: draft.mergeDefaults<BackupFormValues>({
      file: null,
    }),
    onSubmit: async ({ value }) => {
      if (parsedBackup === null) {
        return;
      }
      draft.commit(value);
      await openWith(
        <MasterPasswordModal
          defaultAccount={defaultAccount}
          isLoading={isLoading}
          onSubmit={onSubmit}
        />
      );
    },
  });

  const fileList = useFormSelector(form.store, state => state.values.file);
  const file = fileList?.[0];
  const fieldError = useFormSelector(form.store, state =>
    getFieldErrorMessage(state.fieldMeta.file?.errors ?? [])
  );

  const selectedRead = backupRead?.file === file ? backupRead : null;
  const parsedBackup = selectedRead?.parsed ?? null;
  const uploadError = selectedRead?.parsed === null ? "Invalid backup file." : undefined;
  const fileError = fieldError ?? uploadError;
  const defaultAccount = parsedBackup?.defaultAccount ?? null;

  const restoreAuthenticatedBackup = async (key: string) => {
    if (parsedBackup === null) {
      return;
    }
    const { backup, nonce } = await prepareWebBackup(parsedBackup.backup, key);
    await reloadWithBackup(backup, persistor, () => reloadWithSession(nonce));
    trackSuccessfulConnection("onboarding", "restore_from_backup");
  };
  // The password opens the file, not the wallet stored in this browser.
  const { isLoading, handleLogin } = useLoginToWallet(
    defaultAccount,
    restoreAuthenticatedBackup,
    "backupFile"
  );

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

  const onSubmit = async (password: string | undefined, checkPassword: CheckPassword) =>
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
        await checkPassword(async () =>
          handleLogin()(parsedBackup.credentials, { password: password ?? "" })
        );
      }
    });

  return (
    <form.AppForm>
      <form
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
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
                {/* A long file name wraps inside the button, so all of it can be checked. */}
                <Button
                  width="full"
                  height="auto"
                  minHeight="42px"
                  paddingY="8px"
                  fontSize="14px"
                  fontWeight="400"
                  whiteSpace="normal"
                  border="none"
                  borderRadius="0"
                  onClick={() => {
                    setBackupRead(null);
                    form.setFieldValue("file", null);
                  }}
                  rightIcon=<Icon as={CloseIcon} flexShrink={0} color={color("400")} />
                >
                  <Text as="span" minWidth={0} fontSize="inherit" overflowWrap="anywhere">
                    {file.name}
                  </Text>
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

            <form.Field name="file">
              {field => (
                <Input
                  key={fileList !== null ? "has-file" : "no-file"}
                  display="none"
                  accept=".json,application/JSON"
                  data-testid="file-input"
                  id="backup-file-input"
                  onChange={event => field.handleChange(event.target.files)}
                  type="file"
                  variant="unstyled"
                />
              )}
            </form.Field>
            {fileError !== undefined && <FormErrorMessage>{fileError}</FormErrorMessage>}
          </FormControl>
          <Button width="full" isDisabled={parsedBackup === null} type="submit" variant="primary">
            Next
          </Button>
        </Flex>
      </form>
    </form.AppForm>
  );
};
