import { render, screen } from "../testUtils";

import { PasswordStrengthBar, validatePasswordStrength } from "./passwordStrength";

describe("validatePasswordStrength and <PasswordStrengthBar />", () => {
  it.each([
    {
      password: "",
      score: 0,
      label: "Empty",
      hasError: true,
    },
    {
      password: "123",
      score: 1,
      label: "Weak",
      hasError: true,
    },
    {
      password: "123A",
      score: 2,
      label: "Fair",
      hasError: true,
    },
    {
      password: "1234567890a!",
      score: 3,
      label: "Good",
      hasError: true,
    },
    {
      password: "1234567890a-=A!",
      score: 4,
      label: "Strong",
      hasError: false,
    },
  ])("scores $password as $score ($label)", ({ password, score, label, hasError }) => {
    const result = validatePasswordStrength(password);
    expect(result.score).toBe(score);
    expect(result.label).toBe(label);
    expect(result.error !== undefined).toBe(hasError);
  });

  it("renders requirement badges purely from props and hides passed state when untouched", () => {
    const { rerender } = render(<PasswordStrengthBar isDirty={false} value="1234567890a-=A!" />);
    expect(screen.getByTestId("minlength-failed")).toBeInTheDocument();
    expect(screen.getByTestId("uppercase-failed")).toBeInTheDocument();
    expect(screen.getByTestId("number-failed")).toBeInTheDocument();
    expect(screen.getByTestId("special-failed")).toBeInTheDocument();
    // The rules are secondary text, which each theme makes readable on its own surfaces.
    expect(screen.getByText("At least one number")).toHaveStyle({
      color: "var(--maroni-color-text-secondary)",
    });

    rerender(<PasswordStrengthBar isDirty value="1234567890a!" />);
    expect(screen.getByTestId("minlength-passed")).toBeInTheDocument();
    expect(screen.getByTestId("number-passed")).toBeInTheDocument();
    expect(screen.getByTestId("special-passed")).toBeInTheDocument();
    expect(screen.getByTestId("uppercase-failed")).toBeInTheDocument();

    rerender(<PasswordStrengthBar value="1234567890a-=A!" />);
    expect(screen.getByTestId("minlength-passed")).toBeInTheDocument();
    expect(screen.getByTestId("uppercase-passed")).toBeInTheDocument();
    expect(screen.getByTestId("number-passed")).toBeInTheDocument();
    expect(screen.getByTestId("special-passed")).toBeInTheDocument();
  });
});
