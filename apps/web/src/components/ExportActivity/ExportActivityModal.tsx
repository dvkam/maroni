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
  ModalHeader,
  Select,
  Spinner,
  Text,
  UnorderedList,
  VStack,
} from "@maroni/components/ui";
import {
  ActivityExportAnnouncer,
  type ActivityExportResult,
  ActivityReportPrintView,
  type DeliverReport,
  EXPORT_FORMATS,
  LARGE_EXPORT_NOTE,
  OUTCOME_MESSAGES,
  TIMEFRAME_PRESETS,
  activityExportDefaults,
  describeTimeframe,
  describeUtcWindow,
  exportFormatDescription,
  exportFormatLabel,
  formatRows,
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
import { type Account, EXPORT_ROW_WARNING_THRESHOLD } from "@maroni/core";
import { useAllAccounts, useSelectedNetwork } from "@maroni/state";
import { formatPkh, isEtherlinkMichelson, networkDisplayName } from "@maroni/tezos";
import { useEffect, useId, useRef, useState } from "react";

import { useColor } from "../../styles/useColor";
import { ModalCloseButton } from "../CloseButton";
import { FormFieldControl } from "../form/FormFieldControl";

const TABULAR = { fontVariantNumeric: "tabular-nums" } as const;

/**
 * The browser's print dialog shows the report, and the person prints it or saves it as a PDF
 * there. `print()` returns once that dialog has closed, or, where a browser prints from a copy of
 * the page, once it has made the copy; either way the report can leave the page then.
 */
const printInBrowser: DeliverReport = async () => {
  window.print();
  return Promise.resolve({ status: "printed" });
};

/**
 * Exports the activity of the chosen accounts on the selected network as a file, or prints it as
 * a report. Opened from the Activity view, which loads this module only when the user asks for
 * it.
 */
export const ExportActivityModal = ({ accounts }: { accounts: Account[] }) => {
  const color = useColor();
  const { onClose } = useDynamicModalContext();
  const network = useSelectedNetwork();
  const allAccounts = useAllAccounts();
  const listed = allAccounts.map(account => account.address.pkh);
  const accountLabels = Object.fromEntries(
    allAccounts.map(account => [account.address.pkh, account.label])
  );
  const { state, announcement, isBusy, start, cancel, reset, reportReady } = useActivityExport({
    deliverReport: printInBrowser,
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
      <ModalHeader>
        <Heading size="xl">Export activity</Heading>
        <ModalCloseButton />
      </ModalHeader>

      {state.status === "running" && (
        <RunningView
          fetched={state.fetched}
          networkName={networkDisplayName(network)}
          onCancel={cancel}
        />
      )}

      {state.status === "printing" && (
        <>
          <ModalBody>
            <Flex alignItems="center" gap="12px">
              <Spinner size="sm" />
              <Text size="md">Opening the print dialog</Text>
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
            <ModalBody gap="24px">
              <Text color={color("700")} size="md">
                Network: {networkDisplayName(network)}
              </Text>

              <FormFieldControl
                aria-labelledby={accountsLabelId}
                errorTestId="accounts-error"
                name="accounts"
              >
                <FormLabel id={accountsLabelId}>Accounts</FormLabel>
                <form.Field
                  name="accounts"
                  validators={{
                    onMount: validateExportAccounts,
                    onChange: validateExportAccounts,
                  }}
                >
                  {field => (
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
                            <Text as="span" color={color("600")} size="sm">
                              {formatPkh(pkh)}
                            </Text>
                          </Checkbox>
                        );
                      })}
                    </VStack>
                  )}
                </form.Field>
              </FormFieldControl>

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
                    <Box marginTop="-12px">
                      {error !== undefined && (
                        <FormErrorMessage data-testid="timeframe-error">{error}</FormErrorMessage>
                      )}
                      {timeframe && (
                        <Text id={timeframeHintId} color={color("600")} size="sm">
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
                        color={color("600")}
                        data-testid="format-description"
                        size="sm"
                      >
                        {exportFormatDescription(field.state.value)}
                      </Text>
                    </>
                  )}
                </form.Field>
              </FormControl>
            </ModalBody>

            <ModalFooter flexDirection="column" gap="12px">
              {isUnavailable && (
                <Text color="error" size="sm">
                  Activity export is not available on this network.
                </Text>
              )}
              {state.outcome && (
                <Text color={color("700")} data-testid="export-outcome" size="sm">
                  {OUTCOME_MESSAGES[state.outcome]}
                </Text>
              )}
              <form.FormSubmitButton
                width="100%"
                isDisabled={isUnavailable || isBusy}
                size="lg"
                variant="primary"
              >
                Export
              </form.FormSubmitButton>
            </ModalFooter>
          </form>
        </form.AppForm>
      )}
    </ModalContent>
  );
};

const RunningView = ({
  fetched,
  networkName,
  onCancel,
}: {
  fetched: number;
  networkName: string;
  onCancel: () => void;
}) => {
  const color = useColor();
  const cancelRef = useRef<HTMLButtonElement>(null);

  // The button that started the export is gone; focus moves to the one that stops it.
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <>
      <ModalBody gap="12px">
        <Flex alignItems="center" gap="12px">
          <Spinner size="sm" />
          <Text size="md">Fetching activity from {networkName}</Text>
        </Flex>
        <Heading data-testid="export-progress" size="lg" style={TABULAR}>
          {formatRows(fetched)} fetched
        </Heading>
        <Text color={color("600")} size="sm">
          Accounts with a long history can take a few minutes. Closing this dialog cancels the
          export.
        </Text>
        {fetched > EXPORT_ROW_WARNING_THRESHOLD && (
          <Text color={color("700")} size="sm">
            {LARGE_EXPORT_NOTE}
          </Text>
        )}
      </ModalBody>
      <ModalFooter>
        <Button ref={cancelRef} width="100%" onClick={onCancel} size="lg" variant="secondary">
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
  const color = useColor();
  const doneRef = useRef<HTMLButtonElement>(null);
  const subject = result.format === "pdf_print" ? "report" : "file";

  useEffect(() => {
    doneRef.current?.focus();
  }, []);

  return (
    <>
      <ModalBody gap="16px">
        {result.delivery === "print" ? (
          <Box data-testid="export-printed">
            <Text size="md">The report went to your browser’s print dialog.</Text>
            <Text color={color("600")} size="sm">
              If you closed that dialog without printing or saving a PDF, export the report again.
            </Text>
          </Box>
        ) : (
          <Box>
            <Text color={color("600")} size="sm">
              Saved as
            </Text>
            <Text data-testid="export-filename" size="md" wordBreak="break-all">
              {result.filename}
            </Text>
          </Box>
        )}
        <UnorderedList data-testid="export-summary" spacing="4px">
          <ListItem style={TABULAR}>{formatRows(result.rowCount)}</ListItem>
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
      </ModalBody>
      <ModalFooter gap="12px">
        <Button ref={doneRef} width="full" onClick={onClose} variant="primary">
          Done
        </Button>
        <Button width="full" onClick={onExportAnother} variant="secondary">
          Export another file
        </Button>
      </ModalFooter>
    </>
  );
};
