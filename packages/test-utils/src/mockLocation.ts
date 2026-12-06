const originalWindowLocation = window.location;

export const mockWindowLocation = () => {
  Object.defineProperty(window, "location", {
    value: {
      reload: jest.fn(),
      pathname: "",
    },
    configurable: true,
    writable: true,
  });
};

export const restoreOriginalWindowLocation = () => {
  Object.defineProperty(window, "location", {
    value: originalWindowLocation,
    configurable: true,
    writable: true,
  });
};
