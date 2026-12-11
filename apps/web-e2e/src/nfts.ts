import { Buffer } from "node:buffer";
import { crc32, deflateSync } from "node:zlib";

import { type Answer, type Responder, json } from "./network";
import { FIRST_ACCOUNT } from "./wallet";

/** The host the web app loads NFT images from: it turns `ipfs://` into this gateway's URLs. */
export const IPFS_GATEWAY_HOST = "ipfs.io";

// A contract of each NFT, for the collection the tile names.
const COLLECTIONS = [
  { address: "KT1RJ6PbjHpwc3M5rw5s2Nbmefwbuwbdxton", alias: "OBJKTs" },
  { address: "KT1LHHLso8zQWQWg1HUukajdxxbkGfNoHjh6", alias: "Tezzardz" },
  { address: "KT1KEa8z6vWXDJrVqtMrAeDVzsvxat3kHaCE", alias: undefined },
] as const;

export type NFTImage = {
  /** The path of the image after `ipfs://`, which is also its name in the gateway's URL. */
  readonly cid: string;
  readonly answer: () => Answer;
};

/** An SVG of a natural size, so the browser lays it out like a bitmap of that size. */
export const svgImage = (cid: string, width: number, height: number): NFTImage => ({
  cid,
  answer: () => ({
    fixture: `ipfs: ${cid}, ${width}x${height} SVG`,
    body: [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`,
      `<rect width="100%" height="100%" fill="#3a3aff"/>`,
      `<circle cx="50%" cy="50%" r="${Math.min(width, height) / 3}" fill="#fb4f57"/>`,
      "</svg>",
    ].join(""),
    contentType: "image/svg+xml",
  }),
});

const pngChunk = (type: string, data: Buffer) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, checksum]);
};

/**
 * A PNG checkerboard of `size` by `size` pixels: small pixel art, which a tile shows many times
 * its natural size.
 */
export const pixelArtImage = (cid: string, size: number): NFTImage => ({
  cid,
  answer: () => {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(size, 0);
    header.writeUInt32BE(size, 4);
    // 8 bits per channel, RGB, deflate, no filter method variants, no interlace.
    header.set([8, 2, 0, 0, 0], 8);
    const rows = Array.from({ length: size }, (_, y) =>
      Buffer.from([
        0,
        ...Array.from({ length: size }, (__, x) =>
          (x + y) % 2 === 0 ? [0x16, 0x16, 0x2b] : [0xfc, 0x78, 0x84]
        ).flat(),
      ])
    );
    return {
      fixture: `ipfs: ${cid}, ${size}x${size} PNG`,
      body: Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        pngChunk("IHDR", header),
        pngChunk("IDAT", deflateSync(Buffer.concat(rows))),
        pngChunk("IEND", Buffer.alloc(0)),
      ]),
      contentType: "image/png",
    };
  },
});

/** An image the gateway does not have. */
export const missingImage = (cid: string): NFTImage => ({
  cid,
  answer: () => ({
    fixture: `ipfs: ${cid}, not found`,
    status: 404,
    body: "Not found",
    contentType: "text/plain",
  }),
});

export type NFTFixture = { readonly name: string; readonly image: NFTImage };

/**
 * TzKT's balance rows of NFTs that the first account holds, one of each, with the fields the app
 * reads (fromRawTokenBalance in packages/core/src/TokenBalance.ts). The first comes first.
 */
export const nftBalanceRows = (nfts: readonly NFTFixture[]) =>
  nfts.map(({ name, image }, index) => {
    const collection = COLLECTIONS[index % COLLECTIONS.length] ?? COLLECTIONS[0];
    return {
      id: 1000 + index,
      account: { address: FIRST_ACCOUNT },
      token: {
        id: 2000 + index,
        contract:
          collection.alias === undefined
            ? { address: collection.address }
            : { address: collection.address, alias: collection.alias },
        tokenId: String(index),
        standard: "fa2",
        totalSupply: "1",
        metadata: { name, decimals: "0", displayUri: `ipfs://${image.cid}` },
      },
      balance: "1",
      // Newer first: the grid keeps TzKT's order.
      lastLevel: 10_000_000 - index,
    };
  });

/** The token balances of the first account: the NFTs given. */
export const tzktFirstAccountNFTs =
  (nfts: readonly NFTFixture[]): Responder =>
  url =>
    url.pathname === "/v1/tokens/balances" && url.searchParams.get("account.in") === FIRST_ACCOUNT
      ? json(`tzkt: ${nfts.length} NFTs of the first account`, nftBalanceRows(nfts), {
          "Tzkt-Level": "11000000",
        })
      : undefined;

/**
 * The IPFS gateway, for the images given. An image whose cid is in `held` is answered only once
 * `release` is called for it, as a slow gateway would.
 */
export const ipfsGateway = (images: readonly NFTImage[]) => {
  const byPath = new Map(images.map(image => [`/ipfs/${image.cid}`, image]));
  const held = new Map<string, PromiseWithResolvers<void>>();
  const hold = (cid: string) => {
    held.set(cid, Promise.withResolvers<void>());
  };
  const responder: Responder = url => {
    const image = byPath.get(url.pathname);
    if (image === undefined) {
      return undefined;
    }
    const wait = held.get(image.cid)?.promise;
    return wait === undefined ? image.answer() : { ...image.answer(), waitFor: wait };
  };
  return {
    responder,
    /** Holds back the answers for these images until they are released. */
    hold: (...cids: string[]) => cids.forEach(hold),
    /** Lets the held answers for these images, or for all of them, go out. */
    release: (...cids: string[]) => {
      for (const [cid, { resolve }] of held) {
        if (cids.length === 0 || cids.includes(cid)) {
          resolve();
          held.delete(cid);
        }
      }
    },
  };
};
