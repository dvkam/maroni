import { useAppForm } from "@maroni/components";

import { PasswordInput } from "./PasswordInput";
import { act, render, screen, userEvent } from "../mocks/testUtils";

const Fixture = () => {
  const form = useAppForm({ defaultValues: { password: "" } });
  return (
    <form.AppForm>
      <form.AppField name="password">{() => <PasswordInput />}</form.AppField>
    </form.AppForm>
  );
};

describe("<PasswordInput/>", () => {
  it("hides password by default", () => {
    render(<Fixture />);

    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(screen.getByTestId("eye-icon")).toBeInTheDocument();
  });

  it("shows password on click icon", async () => {
    const user = userEvent.setup();
    render(<Fixture />);

    await act(() => user.click(screen.getByTestId("eye-icon")));

    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    expect(screen.getByTestId("eye-slash-icon")).toBeInTheDocument();
  });

  it("shows and hide password on click icon", async () => {
    const user = userEvent.setup();
    render(<Fixture />);

    await act(() => user.click(screen.getByTestId("eye-icon")));

    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");

    await act(() => user.click(screen.getByTestId("eye-slash-icon")));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  });
});
