const originalWindowLocation = typeof window === "undefined" ? undefined : window.location;

export const mockWindowLocation = () => {
  delete (window as any).location;
  (window as any).location = {
    reload: jest.fn(),
    pathname: "",
  };
};

export const restoreOriginalWindowLocation = () => {
  if (!originalWindowLocation) {
    return;
  }
  delete (window as any).location;
  (window as any).location = originalWindowLocation;
};
