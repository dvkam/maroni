export const fileUploadMock = (value: unknown) => {
  const content = JSON.stringify(value);
  const file = new File([content], "backup.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => Promise.resolve(content) });
  return file;
};
