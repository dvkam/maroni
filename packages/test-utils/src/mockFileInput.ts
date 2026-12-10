const implOf = (wrapper: object): unknown => {
  const symbol = Object.getOwnPropertySymbols(wrapper).find(key => key.description === "impl");
  return symbol === undefined ? undefined : Reflect.get(wrapper, symbol);
};

/**
 * jsdom cannot build a `FileList` and its files have no `text()`. This adds the `DataTransfer`
 * and `Blob.text()` a browser provides, so a test can choose files in a file input the way
 * the native picker does. Both reach into jsdom's own objects, which is the only way in.
 */
export const mockFileInput = () => {
  class DataTransferMock {
    readonly files: FileList;
    readonly items = {
      add: (file: File) => {
        const list = implOf(this.files);
        if (Array.isArray(list)) {
          list.push(implOf(file));
        }
      },
    };

    constructor() {
      const input = document.createElement("input");
      input.type = "file";
      this.files = input.files!;
    }
  }

  Object.defineProperty(globalThis, "DataTransfer", {
    configurable: true,
    writable: true,
    value: DataTransferMock,
  });
  Object.defineProperty(Blob.prototype, "text", {
    configurable: true,
    writable: true,
    async value(this: Blob) {
      const bytes: unknown = Reflect.get(Object(implOf(this)), "_buffer");
      return Promise.resolve(
        new TextDecoder().decode(ArrayBuffer.isView(bytes) ? bytes : new Uint8Array())
      );
    },
  });
};
