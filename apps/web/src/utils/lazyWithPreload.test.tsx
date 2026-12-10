import { act, render, screen } from "@testing-library/react";
import { type ReactNode, Suspense } from "react";

import { lazyWithPreload } from "./lazyWithPreload";

const Greeting = ({ name }: { name: string }) => <p>Hello {name}</p>;

const renderInSuspense = (children: ReactNode) =>
  render(<Suspense fallback={<p>Loading</p>}>{children}</Suspense>);

describe("lazyWithPreload", () => {
  it("suspends on its first render when it has not been preloaded", async () => {
    const loading = Promise.resolve(Greeting);
    const LazyGreeting = lazyWithPreload(() => loading);

    renderInSuspense(<LazyGreeting name="Alice" />);

    expect(screen.getByText("Loading")).toBeInTheDocument();
    expect(screen.queryByText("Hello Alice")).not.toBeInTheDocument();

    await act(() => loading);
    expect(screen.getByText("Hello Alice")).toBeInTheDocument();
  });

  it("renders on its first render once preloaded", async () => {
    const load = vi.fn(() => Promise.resolve(Greeting));
    const LazyGreeting = lazyWithPreload(load);

    await expect(LazyGreeting.preload()).resolves.toBe(Greeting);
    renderInSuspense(<LazyGreeting name="Alice" />);

    expect(screen.getByText("Hello Alice")).toBeInTheDocument();
    expect(screen.queryByText("Loading")).not.toBeInTheDocument();
    expect(load).toHaveBeenCalledOnce();
  });
});
