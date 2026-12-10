import { Text, type TextProps } from "@maroni/components/ui";

import packageInfo from "../../package.json";
import colors from "../style/colors";

export const AppVersion = ({ isCollapsed, ...props }: TextProps & { isCollapsed?: boolean }) => {
  const versionInfo = isCollapsed ? packageInfo.version : `Maroni v${packageInfo.version}`;

  return (
    <Text color={colors.gray[450]} {...props}>
      {versionInfo}
    </Text>
  );
};
