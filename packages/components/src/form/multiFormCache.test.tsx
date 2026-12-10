import { useDynamicModalContext } from "../components/DynamicDisclosure/DynamicDisclosure";
import { act, renderHook, screen, userEvent, waitFor } from "../testUtils";
import {
  Box,
  Button,
  FormControl,
  FormLabel,
  Input,
  ModalBody,
  ModalContent,
  ModalHeader,
} from "../ui";

import { useAppForm } from "./formContext";
import { createMultiFormCache, useMultiFormStore } from "./multiFormCache";

const StepSummary = () => {
  const { goBack, allFormValues } = useDynamicModalContext();

  return (
    <ModalContent>
      <ModalHeader>
        <Button onClick={goBack}>Go back</Button>
      </ModalHeader>
      <ModalBody>
        <Box data-testid="all-form-values">{JSON.stringify(allFormValues.current)}</Box>
      </ModalBody>
    </ModalContent>
  );
};

const StepTwo = () => {
  const { goBack, openWith } = useDynamicModalContext();
  const draft = useMultiFormStore();
  const form = useAppForm({
    defaultValues: draft.mergeDefaults({ param2: "", param3: "" }),
    onSubmit: async ({ value }) => {
      draft.commit(value);
      await openWith(<StepSummary />);
    },
  });

  return (
    <ModalContent>
      <ModalHeader>
        <Button onClick={goBack}>Go back</Button>
      </ModalHeader>
      <ModalBody>
        <form
          data-testid="step2-form"
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppForm>
            <form.AppField name="param2">
              {field => (
                <FormControl>
                  <FormLabel htmlFor="step2-param2">param 2</FormLabel>
                  <Input
                    id="step2-param2"
                    onChange={event => field.handleChange(event.target.value)}
                    value={field.state.value}
                  />
                </FormControl>
              )}
            </form.AppField>
            <form.AppField name="param3">
              {field => (
                <FormControl>
                  <FormLabel htmlFor="step2-param3">param 3</FormLabel>
                  <Input
                    id="step2-param3"
                    onChange={event => field.handleChange(event.target.value)}
                    value={field.state.value}
                  />
                </FormControl>
              )}
            </form.AppField>
            <form.FormSubmitButton>Continue</form.FormSubmitButton>
          </form.AppForm>
        </form>
      </ModalBody>
    </ModalContent>
  );
};

const StepOne = () => {
  const { openWith } = useDynamicModalContext();
  const draft = useMultiFormStore();
  const form = useAppForm({
    defaultValues: draft.mergeDefaults({ param1: "", param2: "" }),
    onSubmit: async ({ value }) => {
      draft.commit(value);
      await openWith(<StepTwo />);
    },
  });

  return (
    <ModalContent>
      <ModalBody>
        <form
          data-testid="step1-form"
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppForm>
            <form.AppField name="param1">
              {field => (
                <FormControl>
                  <FormLabel htmlFor="step1-param1">param 1</FormLabel>
                  <Input
                    id="step1-param1"
                    onChange={event => field.handleChange(event.target.value)}
                    value={field.state.value}
                  />
                </FormControl>
              )}
            </form.AppField>
            <form.AppField name="param2">
              {field => (
                <FormControl>
                  <FormLabel htmlFor="step1-param2">param 2</FormLabel>
                  <Input
                    id="step1-param2"
                    onChange={event => field.handleChange(event.target.value)}
                    value={field.state.value}
                  />
                </FormControl>
              )}
            </form.AppField>
            <form.FormSubmitButton>Continue</form.FormSubmitButton>
          </form.AppForm>
        </form>
      </ModalBody>
    </ModalContent>
  );
};

describe("createMultiFormCache and useMultiFormStore", () => {
  it("merges, reads, commits, and clears isolated snapshots", () => {
    const backing: Record<string, unknown> = {};
    const cache = createMultiFormCache(backing);

    cache.commit({ account: { label: "Primary" }, amount: "10" });
    expect(cache.mergeDefaults({ account: { label: "Default", fee: "1" }, amount: "" })).toEqual({
      account: { label: "Primary", fee: "1" },
      amount: "10",
    });

    cache.clear();
    expect(cache.read()).toEqual({});
  });

  it("preserves and updates multi-step form drafts across navigation", async () => {
    const user = userEvent.setup();
    const {
      result: {
        current: { openWith },
      },
    } = renderHook(() => useDynamicModalContext());

    await act(async () => openWith(<StepOne />));
    await waitFor(() => expect(screen.getByTestId("step1-form")).toBeVisible());

    await act(async () => {
      await user.type(screen.getByLabelText("param 1"), "value 1");
      await user.type(screen.getByLabelText("param 2"), "value 2");
      await user.click(screen.getByRole("button", { name: "Continue" }));
    });
    await waitFor(() => expect(screen.getByTestId("step2-form")).toBeVisible());

    await act(async () => {
      await user.type(screen.getByLabelText("param 2"), "value 2 overwritten");
      await user.type(screen.getByLabelText("param 3"), "value 3");
      await user.click(screen.getByRole("button", { name: "Continue" }));
    });
    await waitFor(() => expect(screen.getByTestId("all-form-values")).toBeVisible());

    expect(JSON.parse(screen.getByTestId("all-form-values").textContent)).toEqual({
      param1: "value 1",
      param2: "value 2 overwritten",
      param3: "value 3",
    });

    await act(async () => user.click(screen.getByRole("button", { name: "Go back" })));
    await waitFor(() => expect(screen.getByTestId("step2-form")).toBeVisible());
    expect(screen.getByLabelText("param 2")).toHaveValue("value 2 overwritten");
    expect(screen.getByLabelText("param 3")).toHaveValue("value 3");

    await act(async () => {
      await user.clear(screen.getByLabelText("param 3"));
      await user.type(screen.getByLabelText("param 3"), "value 3 updated");
      await user.click(screen.getByRole("button", { name: "Continue" }));
    });
    await waitFor(() => expect(screen.getByTestId("all-form-values")).toBeVisible());

    expect(JSON.parse(screen.getByTestId("all-form-values").textContent)).toEqual({
      param1: "value 1",
      param2: "value 2 overwritten",
      param3: "value 3 updated",
    });
  });
});
