import { StyleSheet, Text, View } from "react-native";

import { useFormSelector, withForm } from "../../../components/form";
import { colors, fontSizes, radii, spacing } from "../../../theme";

export type SeedPhraseFormValues = {
  mnemonic: { val: string }[];
};

export const MNEMONIC_SIZE = 24;

export const createEmptyMnemonic = (): { val: string }[] =>
  Array.from({ length: MNEMONIC_SIZE }, () => ({ val: "" }));

export const MnemonicGrid = withForm({
  defaultValues: {
    mnemonic: createEmptyMnemonic(),
  },
  render: function MnemonicGridRender({ form }) {
    const count = useFormSelector(form.store, state => state.values.mnemonic.length);
    const rowsNumber = Math.ceil(count / 3);
    const rows = Array.from({ length: rowsNumber }, (_, rowIndex) =>
      Array.from({ length: 3 }, (_, colIndex) => rowIndex * 3 + colIndex).filter(
        index => index < count
      )
    );

    return (
      <form.AppField mode="array" name="mnemonic">
        {() => (
          <View style={styles.grid}>
            {rows.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.row}>
                {row.map(index => (
                  <View key={index} style={styles.cell}>
                    <Text style={styles.indexLabel}>{index + 1}</Text>
                    <form.AppField name={`mnemonic[${index}].val`}>
                      {field => (
                        <field.FormTextInput
                          autoCapitalize="none"
                          autoCorrect={false}
                          multiline={false}
                          numberOfLines={1}
                          placeholder={`word #${index + 1}`}
                          spellCheck={false}
                          style={styles.input}
                        />
                      )}
                    </form.AppField>
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}
      </form.AppField>
    );
  },
});

const styles = StyleSheet.create({
  grid: {
    flex: 1,
    gap: spacing.md,
  },
  row: {
    flexDirection: "row",
    justifyContent: "flex-start",
    gap: spacing.md,
  },
  cell: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  indexLabel: {
    flex: 1,
    color: colors.textMuted,
    width: 28,
    fontSize: fontSizes.sm,
  },
  input: {
    flex: 4,
    borderRadius: radii.md,
    color: colors.textPrimary,
    textAlign: "center",
    padding: 0,
    paddingVertical: 10,
    fontSize: fontSizes.sm,
  },
});
