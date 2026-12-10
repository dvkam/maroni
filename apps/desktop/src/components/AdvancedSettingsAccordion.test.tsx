import { useAppForm, useFormSelector } from "@maroni/components";
import { executeParams } from "@maroni/test-utils";

import { AdvancedSettingsAccordion } from "./AdvancedSettingsAccordion";
import { act, render, screen, userEvent } from "../mocks/testUtils";

const TestComponent = () => {
  const form = useAppForm({
    defaultValues: {
      executeParams: [
        executeParams({
          fee: 100,
        }),
      ],
    },
  });
  const realFee = useFormSelector(form.store, state => state.values.executeParams[0]?.fee ?? 0);

  return (
    <form.AppForm>
      <input data-testid="real-fee-input" readOnly type="number" value={realFee} />
      <AdvancedSettingsAccordion />
    </form.AppForm>
  );
};

describe("<AdvancedSettingsAccordion />", () => {
  it("renders without crashing", () => {
    render(<TestComponent />);
    expect(screen.getByText("Advanced")).toBeVisible();
  });

  it("renders fee input with correct value", () => {
    render(<TestComponent />);
    const feeInput = screen.getByLabelText("Fee");

    expect(feeInput).toHaveValue(0.0001);
  });

  it("updates fee value on change", async () => {
    const user = userEvent.setup();
    render(<TestComponent />);

    await act(() => user.click(screen.getByRole("button", { name: "Advanced" })));

    const feeInput = screen.getByLabelText("Fee");
    const realFeeInput = screen.getByTestId("real-fee-input");

    await act(() => user.clear(feeInput));

    expect(feeInput).toHaveValue(null);
    expect(realFeeInput).toHaveValue(100);

    await act(() => user.type(feeInput, "0.000001"));

    expect(realFeeInput).toHaveValue(1);

    expect(feeInput).toHaveValue(0.000001);
  });

  it("updates gas limit value on change", async () => {
    const user = userEvent.setup();
    render(<TestComponent />);
    await act(() => user.click(screen.getByRole("button", { name: "Advanced" })));

    const gasLimitInput = screen.getByLabelText("Gas Limit");

    await act(() => user.type(gasLimitInput, "1000"));

    expect(gasLimitInput).toHaveValue(1000);
  });

  it("updates storage limit value on change", async () => {
    const user = userEvent.setup();
    render(<TestComponent />);
    await act(() => user.click(screen.getByRole("button", { name: "Advanced" })));

    const storageLimitInput = screen.getByLabelText("Storage Limit");

    await act(() => user.type(storageLimitInput, "1000"));

    expect(storageLimitInput).toHaveValue(1000);
  });
});
