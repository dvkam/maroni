import type { Preview, ReactRenderer } from "@storybook/react";
import type { PartialStoryFn, StoryContext } from "@storybook/types";
import { dark, light } from "../src/styles/colors";
import theme from "../src/styles/theme";
import { MaroniTheme } from "../src/providers/MaroniTheme";
import { useColorMode } from "@maroni/components/ui";
import { useEffect } from "react";

const ThemeToggleSync = ({
  story,
  context,
}: {
  story: PartialStoryFn<ReactRenderer>;
  context: StoryContext<ReactRenderer>;
}) => {
  const { colorMode, toggleColorMode } = useColorMode();

  useEffect(() => {
    if (context.globals["theme"] !== colorMode) {
      toggleColorMode();
    }
  }, [context.globals["theme"], colorMode, toggleColorMode]);

  return story();
};

const preview: Preview = {
  decorators: [
    (story, context) => (
      <MaroniTheme>
        <ThemeToggleSync story={story} context={context} />
      </MaroniTheme>
    ),
  ],
  globalTypes: {
    theme: {
      description: "Global theme for components",
      defaultValue: "light",
      toolbar: {
        // The label to show for this toolbar item
        title: "Theme",
        // Array of plain string values or MenuItem shape (see below)
        items: [
          { value: "light", icon: "sun", title: "Light" },
          { value: "dark", icon: "moon", title: "Dark" },
        ],
      },
    },
  },
  parameters: {
    chakra: { theme },
    layout: "centered",
    backgrounds: {
      default: "light",
      values: [
        {
          name: "light",
          value: light.bg,
        },
        {
          name: "dark",
          value: dark.bg,
        },
      ],
    },
    actions: { argTypesRegex: "^on[A-Z].*" },
    controls: {
      expanded: true,
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/,
      },
    },
  },
};

export default preview;
