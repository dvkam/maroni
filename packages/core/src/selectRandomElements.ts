// Kept apart from ./helpers: onboarding uses it on the Welcome screen, and ./helpers pulls in
// Taquito for operation building, which would otherwise land in the web app's entry chunk.
const shuffleArray = <T>(items: T[]): T[] => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i]!;
    result[i] = result[j]!;
    result[j] = temp;
  }
  return result;
};

export const selectRandomElements = <T>(
  arr: T[],
  n: number
): {
  index: number;
  value: T;
}[] => {
  const selected = shuffleArray(arr.map((value, index) => ({ value, index }))).slice(0, n);
  selected.sort((a, b) => a.index - b.index);
  return selected;
};
