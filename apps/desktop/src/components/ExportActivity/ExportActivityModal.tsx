import {
  ActivityExportAnnouncer,
  type ActivityExportResult,
  ActivityReportPrintView,
  type DeliverReport,
  EXPORT_FORMATS,
  FormSubmitButton,
  LARGE_EXPORT_NOTE,
  OUTCOME_MESSAGES,
  TIMEFRAME_PRESETS,
  activityExportDefaults,
  describeTimeframe,
  describeUtcWindow,
  exportFormatDescription,
  exportFormatLabel,
  formatRowCount,
  resolveTimeframe,
  timeframeError,
  toExportFormat,
  toTimeframePreset,
  toggleExportAccount,
  useActivityExport,
  useAppForm,
  useDynamicModalContext,
  validateExportAccounts,
} from "@maroni/components";
import {
  Box,
  Button,
  Checkbox,
  Flex,
  FormControl,
  FormErrorMessage,
  FormLabel,
  Heading,
  Input,
  ListItem,
  ModalBody,
  ModalContent,
  ModalFooter,
  Select,
  Spinner,
  Text,
  UnorderedList,
  VStack,
} from "@maroni/components/ui";
import { type Account, EXPORT_ROW_WARNING_THRESHOLD } from "@maroni/core";
import { useAllAccounts, useSelectedNetwork } from "@maroni/state";
import { formatPkh, isEtherlinkMichelson } from "@maroni/tezos";
import { useEffect, useId, useRef, useState } from "react";

import colors from "../../style/colors";
import { FieldErrorMessage, FormFieldControl } from "../FormFields";
import { FormPageHeader } from "../SendFlow/FormPageHeader";

const TABULAR = { fontVariantNumeric: "tabular-nums" } as const;

/**
 * Asks the main process to save the window, which shows only the report while it waits, as a
 * PDF where the person chooses. Without Electron's bridge (the dev server in a browser), the
 * browser's print dialog does the same.
 */
const saveAsPdf: DeliverReport = async filename => {
  const { electronAPI } = window as { electronAPI?: Partial<Window["electronAPI"]> };
  if (electronAPI?.saveReportAsPdf === undefined) {
    window.print();
    return { status: "printed" };
  }
  return electronAPI.saveReportAsPdf(filename);
};

/**
 * Exports the activity of the chosen accounts on the selected network as a file, or saves it as
 * a printable report. Opened from the Operations view, which loads this module only when the
 * user asks for it.
 */
export const ExportActivityModal = ({ accounts }: { accounts: Account[] }) => {
  const { onClose } = useDynamicModalContext();
  const network = useSelectedNetwork();
  const allAccounts = useAllAccounts();
  const listed = allAccounts.map(account => account.address.pkh);
  const accountLabels = Object.fromEntries(
    allAccounts.map(account => [account.address.pkh, account.label])
  );
  const { state, announcement, isBusy, start, cancel, reset, reportReady } = useActivityExport({
    deliverReport: saveAsPdf,
  });
  const [today] = useState(() => new Date());
  const [hasStarted, setHasStarted] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const accountsLabelId = useId();
  const timeframeHintId = useId();
  const formatHintId = useId();
  const isUnavailable = isEtherlinkMichelson(network);

  const form = useAppForm({
    defaultValues: activityExportDefaults(
      accounts.map(account => account.address.pkh),
      today
    ),
    validators: {
      onChange: ({ value }) => timeframeError(value),
    },
    onSubmit: ({ value }) => {
      const timeframe = resolveTimeframe(value, new Date());
      if (timeframe) {
        setHasStarted(true);
        start({
          addresses: value.accounts,
          network,
          timeframe,
          format: value.format,
          accountLabels,
        });
      }
    },
  });

  // Coming back from a run, focus returns to the button that started it, once a cancelled run's
  // requests have settled and the button can be pressed again.
  const isFormReady = state.status === "idle" && !isBusy;
  useEffect(() => {
    if (isFormReady && hasStarted) {
      formRef.current?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
    }
  }, [isFormReady, hasStarted]);

  return (
    <ModalContent>
      <ActivityExportAnnouncer>{announcement}</ActivityExportAnnouncer>
      <FormPageHeader
        subTitle={`Save the activity of your accounts on ${network.name} as a file.`}
        title="Export activity"
      />

      {state.status === "running" && <RunningView fetched={state.fetched} onCancel={cancel} />}

      {state.status === "printing" && (
        <>
          <ModalBody>
            <Flex alignItems="center" gap="12px">
              <Spinner size="sm" />
              <Text size="md">Saving the report as a PDF</Text>
            </Flex>
          </ModalBody>
          <ActivityReportPrintView
            onReady={reportReady}
            report={state.report}
            title={state.title}
          />
        </>
      )}

      {state.status === "done" && (
        <ResultView onClose={onClose} onExportAnother={reset} result={state.result} />
      )}

      {state.status === "idle" && (
        <form.AppForm>
          <form
            ref={formRef}
            onSubmit={event => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <ModalBody>
              <VStack alignItems="stretch" gap="20px" spacing="0">
                <form.AppField
                  name="accounts"
                  validators={{
                    onMount: validateExportAccounts,
                    onChange: validateExportAccounts,
                  }}
                >
                  {field => (
                    <FormFieldControl aria-labelledby={accountsLabelId}>
                      <FormLabel id={accountsLabelId}>Accounts</FormLabel>
                      <VStack
                        alignItems="flex-start"
                        gap="12px"
                        maxHeight="176px"
                        overflowY="auto"
                        spacing="0"
                      >
                        {allAccounts.map(account => {
                          const pkh = account.address.pkh;
                          return (
                            <Checkbox
                              key={pkh}
                              isChecked={field.state.value.includes(pkh)}
                              onChange={event =>
                                field.handleChange(
                                  toggleExportAccount(
                                    listed,
                                    field.state.value,
                                    pkh,
                                    event.target.checked
                                  )
                                )
                              }
                            >
                              {account.label}{" "}
                              <Text as="span" color={colors.gray[400]} size="sm">
                                {formatPkh(pkh)}
                              </Text>
                            </Checkbox>
                          );
                        })}
                      </VStack>
                      <FieldErrorMessage data-testid="accounts-error" />
                    </FormFieldControl>
                  )}
                </form.AppField>

                <FormControl>
                  <FormLabel>Time frame</FormLabel>
                  <form.Field name="preset">
                    {field => (
                      <Select
                        aria-describedby={timeframeHintId}
                        name={field.name}
                        onBlur={field.handleBlur}
                        onChange={event => {
                          const preset = toTimeframePreset(event.target.value);
                          if (preset) {
                            field.handleChange(preset);
                          }
                        }}
                        value={field.state.value}
                      >
                        {TIMEFRAME_PRESETS.map(preset => (
                          <option key={preset.value} value={preset.value}>
                            {preset.label}
                          </option>
                        ))}
                      </Select>
                    )}
                  </form.Field>
                </FormControl>

                <form.Subscribe selector={formState => formState.values.preset}>
                  {preset =>
                    preset === "custom" && (
                      <Flex gap="12px">
                        <FormControl>
                          <FormLabel>From</FormLabel>
                          <form.Field name="from">
                            {field => (
                              <Input
                                name={field.name}
                                onBlur={field.handleBlur}
                                onChange={event => field.handleChange(event.target.value)}
                                type="date"
                                value={field.state.value}
                              />
                            )}
                          </form.Field>
                        </FormControl>
                        <FormControl>
                          <FormLabel>To</FormLabel>
                          <form.Field name="to">
                            {field => (
                              <Input
                                name={field.name}
                                onBlur={field.handleBlur}
                                onChange={event => field.handleChange(event.target.value)}
                                type="date"
                                value={field.state.value}
                              />
                            )}
                          </form.Field>
                        </FormControl>
                      </Flex>
                    )
                  }
                </form.Subscribe>

                <form.Subscribe selector={formState => formState.values}>
                  {values => {
                    const error = timeframeError(values);
                    const timeframe = resolveTimeframe(values, today);
                    return (
                      <Box marginTop="-8px">
                        {error !== undefined && (
                          <FormErrorMessage data-testid="timeframe-error">{error}</FormErrorMessage>
                        )}
                        {timeframe && (
                          <Text id={timeframeHintId} color={colors.gray[400]} size="sm">
                            Dates are in your time zone. In UTC: {describeUtcWindow(timeframe)}.
                          </Text>
                        )}
                      </Box>
                    );
                  }}
                </form.Subscribe>

                <FormControl>
                  <FormLabel>Format</FormLabel>
                  <form.Field name="format">
                    {field => (
                      <>
                        <Select
                          aria-describedby={formatHintId}
                          name={field.name}
                          onBlur={field.handleBlur}
                          onChange={event => {
                            const format = toExportFormat(event.target.value);
                            if (format) {
                              field.handleChange(format);
                            }
                          }}
                          value={field.state.value}
                        >
                          {EXPORT_FORMATS.map(format => (
                            <option key={format.value} value={format.value}>
                              {format.label}
                            </option>
                          ))}
                        </Select>
                        <Text
                          id={formatHintId}
                          marginTop="8px"
                          color={colors.gray[400]}
                          data-testid="format-description"
                          size="sm"
                        >
                          {exportFormatDescription(field.state.value)}
                        </Text>
                      </>
                    )}
                  </form.Field>
                </FormControl>
              </VStack>
            </ModalBody>

            <ModalFooter flexDirection="column" gap="12px">
              {isUnavailable && (
                <Text color="warning" size="sm">
                  Activity export is not available on this network.
                </Text>
              )}
              {state.outcome && (
                <Text color={colors.gray[400]} data-testid="export-outcome" size="sm">
                  {OUTCOME_MESSAGES[state.outcome]}
                </Text>
              )}
              <FormSubmitButton
                width="100%"
                marginBottom="8px"
                isDisabled={isUnavailable || isBusy}
                size="lg"
              >
                Export
              </FormSubmitButton>
            </ModalFooter>
          </form>
        </form.AppForm>
      )}
    </ModalContent>
  );
};

const RunningView = ({ fetched, onCancel }: { fetched: number; onCancel: () => void }) => {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // The button that started the export is gone; focus moves to the one that stops it.
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <>
      <ModalBody>
        <VStack alignItems="flex-start" gap="12px" spacing="0">
          <Flex alignItems="center" gap="12px">
            <Spinner size="sm" />
            <Text size="md">Fetching activity</Text>
          </Flex>
          <Heading data-testid="export-progress" size="lg" style={TABULAR}>
            {formatRowCount(fetched)} rows fetched
          </Heading>
          <Text color={colors.gray[400]} size="sm">
            Accounts with a long history can take a few minutes. Closing this dialog cancels the
            export.
          </Text>
          {fetched > EXPORT_ROW_WARNING_THRESHOLD && (
            <Text color={colors.gray[400]} size="sm">
              {LARGE_EXPORT_NOTE}
            </Text>
          )}
        </VStack>
      </ModalBody>
      <ModalFooter>
        <Button
          ref={cancelRef}
          width="100%"
          marginBottom="8px"
          onClick={onCancel}
          size="lg"
          variant="tertiary"
        >
          Cancel
        </Button>
      </ModalFooter>
    </>
  );
};

const ResultView = ({
  result,
  onClose,
  onExportAnother,
}: {
  result: ActivityExportResult;
  onClose: () => void;
  onExportAnother: () => void;
}) => {
  const doneRef = useRef<HTMLButtonElement>(null);
  const subject = result.format === "pdf_print" ? "report" : "file";

  useEffect(() => {
    doneRef.current?.focus();
  }, []);

  return (
    <>
      <ModalBody>
        <VStack alignItems="stretch" gap="16px" spacing="0">
          {result.delivery === "print" ? (
            <Box data-testid="export-printed">
              <Text size="md">The report went to the print dialog.</Text>
              <Text color={colors.gray[400]} size="sm">
                If you closed that dialog without printing or saving a PDF, export the report again.
              </Text>
            </Box>
          ) : (
            <Box>
              <Text color={colors.gray[400]} size="sm">
                Saved as
              </Text>
              <Text data-testid="export-filename" size="md" wordBreak="break-all">
                {result.filename}
              </Text>
            </Box>
          )}
          <UnorderedList data-testid="export-summary" spacing="4px">
            <ListItem>
              <span style={TABULAR}>{formatRowCount(result.rowCount)}</span> rows
            </ListItem>
            <ListItem>{describeTimeframe(result.timeframe)}, in your time zone</ListItem>
            <ListItem>Network: {result.networkName}</ListItem>
            <ListItem>Format: {exportFormatLabel(result.format)}</ListItem>
          </UnorderedList>
          <Box
            maxHeight="240px"
            overflowY="auto"
            aria-label={`Before you use this ${subject}`}
            role="region"
            tabIndex={0}
          >
            <Heading marginBottom="8px" size="md">
              Before you use this {subject} for taxes
            </Heading>
            <UnorderedList data-testid="export-caveats" spacing="4px">
              {result.caveats.map(caveat => (
                <ListItem key={caveat}>{caveat}</ListItem>
              ))}
            </UnorderedList>
            <Text marginY="8px" size="md">
              No export includes:
            </Text>
            <UnorderedList data-testid="export-not-included" spacing="4px">
              {result.notIncluded.map(item => (
                <ListItem key={item}>{item}</ListItem>
              ))}
            </UnorderedList>
          </Box>
        </VStack>
      </ModalBody>
      <ModalFooter gap="12px">
        <Button ref={doneRef} width="100%" onClick={onClose} size="lg">
          Done
        </Button>
        <Button width="100%" onClick={onExportAnother} size="lg" variant="tertiary">
          Export another file
        </Button>
      </ModalFooter>
    </>
  );
};
