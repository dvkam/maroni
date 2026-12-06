import { Controller, type FieldArrayWithId, useFormContext } from "react-hook-form";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { colors, fontSizes, radii, spacing } from "../../../theme";

type FormValues = {
  mnemonic: { val: string }[];
};

export const MnemonicGrid = <T extends FieldArrayWithId<FormValues>>({
  fields,
}: {
  fields: T[];
}) => {
  const form = useFormContext<FormValues>();

  const rowsNumber = Math.ceil(fields.length / 3);

  // Create 2D array with dynamic rows and 3 columns
  const rows = Array.from(
    { length: rowsNumber },
    (_, rowIndex) =>
      Array.from({ length: 3 }, (_, colIndex) => {
        const index = rowIndex * 3 + colIndex;
        return index < fields.length ? fields[index] : null;
      }).filter((field): field is T => field !== null) // Type guard to remove null entries
  );

  return (
    <View style={styles.grid}>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((field, colIndex) => (
            <View key={field.id} style={styles.cell}>
              <Text style={styles.indexLabel}>{rowIndex * 3 + colIndex + 1}</Text>
              <Controller
                control={form.control}
                name={`mnemonic.${rowIndex * 3 + colIndex}.val`}
                render={({ field: inputField }) => (
                  <TextInput
                    multiline={false}
                    numberOfLines={1}
                    onBlur={inputField.onBlur}
                    onChangeText={inputField.onChange}
                    placeholder={`word #${rowIndex * 3 + colIndex + 1}`}
                    style={styles.input}
                    value={inputField.value}
                  />
                )}
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
};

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
