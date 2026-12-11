import { useReduceMotionSetting } from "@maroni/components/ui";
import { act, render, renderHook } from "@testing-library/react";

import { Slider } from "./Slider";

const reduceMotionOnDevice = () => {
  const withoutPreference = vi.mocked(window.matchMedia).getMockImplementation()!;
  vi.mocked(window.matchMedia).mockImplementation(query =>
    Object.assign(withoutPreference(query), {
      matches: query === "(prefers-reduced-motion: reduce)",
    })
  );
};

const renderSlider = () =>
  render(
    <Slider>
      {["First", "Second", "Third"].map(text => (
        <div key={text}>{text}</div>
      ))}
    </Slider>
  );

const selectedSlide = (container: HTMLElement) =>
  container.querySelector("li.slide.selected")?.textContent;

describe("<Slider />", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    const setting = renderHook(() => useReduceMotionSetting());
    act(() => setting.result.current.setChecked(false));
  });

  it("moves to the next slide on its own", () => {
    const { container } = renderSlider();
    expect(selectedSlide(container)).toBe("First");

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(selectedSlide(container)).toBe("Second");
  });

  it("stays on the first slide when the device reduces motion", () => {
    reduceMotionOnDevice();
    const { container } = renderSlider();

    act(() => {
      vi.advanceTimersByTime(15000);
    });

    expect(selectedSlide(container)).toBe("First");
  });

  it("stays on the first slide when the Reduce motion setting is on", () => {
    const setting = renderHook(() => useReduceMotionSetting());
    act(() => setting.result.current.setChecked(true));
    const { container } = renderSlider();

    act(() => {
      vi.advanceTimersByTime(15000);
    });

    expect(selectedSlide(container)).toBe("First");
  });
});
