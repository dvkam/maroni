import { inflateSync } from "node:zlib";

// Reads the text of each page of a PDF that Chromium printed, so that a test can tell what went
// on which page. Only what Chromium (Skia) writes is understood: objects outside object streams,
// Flate-compressed streams, and text shown through fonts with a ToUnicode map. Anything else
// throws, so a change in what the browser writes fails the test instead of passing it blindly.

type PdfObject = { dictionary: string; stream: Buffer | undefined };

const OBJECT_START = /(\d+)\s+(\d+)\s+obj\b/g;

const readObjects = (pdf: Buffer): Map<number, PdfObject> => {
  // Latin-1 keeps one character per byte, so offsets into the text are offsets into the file.
  const text = pdf.toString("latin1");
  const objects = new Map<number, PdfObject>();
  OBJECT_START.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = OBJECT_START.exec(text)) !== null) {
    const start = match.index + match[0].length;
    const end = text.indexOf("endobj", start);
    const streamAt = text.indexOf("stream", start);
    if (end === -1) {
      throw new Error(`PDF object ${match[1]} has no end`);
    }
    if (streamAt === -1 || streamAt > end) {
      objects.set(Number(match[1]), { dictionary: text.slice(start, end), stream: undefined });
      continue;
    }
    const dictionary = text.slice(start, streamAt);
    const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dictionary)?.[1];
    if (length === undefined) {
      throw new Error(`PDF object ${match[1]} has a stream of unknown length`);
    }
    const dataStart = streamAt + "stream".length + (text[streamAt + 6] === "\r" ? 2 : 1);
    const raw = pdf.subarray(dataStart, dataStart + Number(length));
    const stream = /\/Filter\s*\/FlateDecode/.test(dictionary) ? inflateSync(raw) : raw;
    objects.set(Number(match[1]), { dictionary, stream });
    OBJECT_START.lastIndex = text.indexOf("endobj", dataStart + Number(length));
  }
  return objects;
};

const referenceIn = (text: string, key: string): number | undefined => {
  const value = new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`).exec(text)?.[1];
  return value === undefined ? undefined : Number(value);
};

const referencesIn = (text: string) =>
  [...text.matchAll(/(\d+)\s+\d+\s+R/g)].map(([, id]) => Number(id));

// The dictionary between the brackets that follow `/key`, nested dictionaries included.
const dictionaryAfter = (text: string, key: string): string | undefined => {
  const at = text.indexOf(`/${key}`);
  if (at === -1) {
    return undefined;
  }
  const open = text.indexOf("<<", at);
  if (open === -1) {
    return undefined;
  }
  let depth = 0;
  for (let index = open; index < text.length - 1; index += 1) {
    const pair = text.slice(index, index + 2);
    if (pair === "<<") {
      depth += 1;
      index += 1;
    } else if (pair === ">>") {
      depth -= 1;
      index += 1;
      if (depth === 0) {
        return text.slice(open + 2, index - 1);
      }
    }
  }
  return undefined;
};

const hexToText = (hex: string) => {
  const codes: number[] = [];
  for (let index = 0; index + 4 <= hex.length; index += 4) {
    codes.push(Number.parseInt(hex.slice(index, index + 4), 16));
  }
  return String.fromCharCode(...codes);
};

/** Glyph code to text, from a ToUnicode CMap. */
const readCMap = (cmap: string): Map<number, string> => {
  const map = new Map<number, string>();
  for (const [, block] of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const [, source, target] of (block ?? "").matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi)) {
      map.set(Number.parseInt(source ?? "", 16), hexToText(target ?? ""));
    }
  }
  for (const [, block] of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, low, high, target, list] of (block ?? "").matchAll(
      /<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(?:<([0-9a-f]+)>|\[([^\]]*)\])/gi
    )) {
      const first = Number.parseInt(low ?? "", 16);
      const last = Number.parseInt(high ?? "", 16);
      const targets = list === undefined ? [] : [...list.matchAll(/<([0-9a-f]+)>/gi)];
      for (let code = first; code <= last; code += 1) {
        if (target !== undefined) {
          const base = Number.parseInt(target, 16);
          map.set(code, String.fromCharCode(base + code - first));
        } else {
          map.set(code, hexToText(targets[code - first]?.[1] ?? ""));
        }
      }
    }
  }
  return map;
};

// Text-showing operators with hex strings, and font changes, in the order they are drawn.
const CONTENT_TOKENS = /\/([^\s/<>[\]()]+)\s+[\d.]+\s+Tf|<([0-9a-fA-F\s]*)>|\(((?:\\.|[^\\)])*)\)/g;

const pageText = (
  content: string,
  fonts: ReadonlyMap<string, { map: Map<number, string>; bytes: number }>
) => {
  let font: { map: Map<number, string>; bytes: number } | undefined;
  let text = "";
  for (const [, fontName, hex, literal] of content.matchAll(CONTENT_TOKENS)) {
    if (fontName !== undefined) {
      font = fonts.get(fontName);
      continue;
    }
    if (literal !== undefined) {
      text += literal;
      continue;
    }
    if (hex === undefined || font === undefined) {
      continue;
    }
    const digits = hex.replaceAll(/\s/g, "");
    const width = font.bytes * 2;
    for (let index = 0; index + width <= digits.length; index += width) {
      text += font.map.get(Number.parseInt(digits.slice(index, index + width), 16)) ?? "";
    }
  }
  return text;
};

/** The text of every page of a PDF Chromium printed, in page order. */
export const pdfPageTexts = (pdf: Buffer): string[] => {
  const objects = readObjects(pdf);
  const object = (id: number | undefined) => {
    const found = id === undefined ? undefined : objects.get(id);
    if (found === undefined) {
      throw new Error(`PDF object ${String(id)} is missing`);
    }
    return found;
  };
  const catalog = [...objects.values()].find(({ dictionary }) =>
    /\/Type\s*\/Catalog/.test(dictionary)
  );
  if (catalog === undefined) {
    throw new Error("The PDF has no catalog");
  }

  const pages: number[] = [];
  const collect = (id: number) => {
    const { dictionary } = object(id);
    if (/\/Type\s*\/Pages/.test(dictionary)) {
      const kids = /\/Kids\s*\[([^\]]*)\]/.exec(dictionary)?.[1] ?? "";
      referencesIn(kids).forEach(collect);
    } else {
      pages.push(id);
    }
  };
  collect(referenceIn(catalog.dictionary, "Pages") ?? Number.NaN);

  return pages.map(id => {
    const { dictionary } = object(id);
    const resourcesId = referenceIn(dictionary, "Resources");
    const resources =
      resourcesId === undefined
        ? (dictionaryAfter(dictionary, "Resources") ?? "")
        : object(resourcesId).dictionary;
    const fontDictionary = dictionaryAfter(resources, "Font") ?? "";
    const fonts = new Map<string, { map: Map<number, string>; bytes: number }>();
    for (const [, name, fontId] of fontDictionary.matchAll(/\/([^\s/]+)\s+(\d+)\s+\d+\s+R/g)) {
      const font = object(Number(fontId)).dictionary;
      const toUnicode = referenceIn(font, "ToUnicode");
      if (name === undefined || toUnicode === undefined) {
        continue;
      }
      const cmap = object(toUnicode).stream?.toString("latin1") ?? "";
      // A composite font draws each glyph with two bytes; a simple one with one.
      fonts.set(name, { map: readCMap(cmap), bytes: font.includes("/Type0") ? 2 : 1 });
    }
    const contents = /\/Contents\s*\[([^\]]*)\]/.exec(dictionary)?.[1];
    const contentIds =
      contents === undefined ? [referenceIn(dictionary, "Contents")] : referencesIn(contents);
    const content = contentIds
      .map(contentId => object(contentId).stream?.toString("latin1") ?? "")
      .join("\n");
    return pageText(content, fonts);
  });
};

/** Text without any white space, for finding a value whatever its lines and spacing. */
export const squeezed = (text: string) => text.replaceAll(/\s/g, "");
