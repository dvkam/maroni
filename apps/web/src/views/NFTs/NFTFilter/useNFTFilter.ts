import { useCheckboxGroup } from "@maroni/components/ui";
import { sortedByLastUpdate, tokenContractName } from "@maroni/core";
import { useCurrentAccount, useGetAccountNFTs } from "@maroni/state";
import { useEffect } from "react";

/**
 * This hook should be used in a component that has an NFTFilter in it
 * It provides state management for a CheckboxGroup, which is used to filter
 * all NFTs owned by the current user
 *
 * @returns filtered, sorted NFTs list, checkbox group options and properties
 */
export const useNFTFilter = () => {
  const { value: selected, getCheckboxProps, setValue } = useCheckboxGroup();
  const account = useCurrentAccount()!;
  const address = account.address.pkh;
  const allNFTs = useGetAccountNFTs()(address);
  const groupedNFTs = new Map<string, typeof allNFTs>();
  for (const nft of allNFTs) {
    const key = tokenContractName(nft);
    const group = groupedNFTs.get(key);
    if (group) {
      group.push(nft);
    } else {
      groupedNFTs.set(key, [nft]);
    }
  }
  const options = Array.from(groupedNFTs.entries())
    .map(([name, group]): [string, (typeof group)[number]["contract"]] => [
      name,
      group[0]!.contract,
    ])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  // when we change a user, we should clear the selected filters
  useEffect(() => {
    setValue([]);
    // setValue keeps changing when we use it
    // if we add it to a dependency array it will cause an infinite loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  const nfts = allNFTs.filter(nft => !selected.length || selected.includes(nft.contract));
  const selectedOptions = options.filter(option => selected.includes(option[1]));

  return {
    nfts: sortedByLastUpdate(nfts),
    options,
    getCheckboxProps,
    selected: selectedOptions,
  };
};
