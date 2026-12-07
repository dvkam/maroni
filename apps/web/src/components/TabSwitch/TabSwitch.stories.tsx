import { Box, TabPanel, TabPanels, Tabs } from "@maroni/components/ui";
import { type Meta, type StoryObj } from "@storybook/react";

import { TabSwitch } from "./TabSwitch";

type Story = StoryObj<typeof TabSwitch>;

const defaultOptions = ["Seed Phrase", "Secret Key", "Backup", "Ledger"];

const meta: Meta<typeof TabSwitch> = {
  component: TabSwitch,
  title: "TabSwitch",
  argTypes: {
    options: { control: "object", defaultValue: defaultOptions },
  },
  args: { options: defaultOptions },
  decorators: [
    Story => (
      <Box minWidth="300px" minHeight="300px" padding="20px" background="white">
        <Tabs variant="onboarding">
          <Story />

          <TabPanels>
            <TabPanel index={0}>Panel 1</TabPanel>
            <TabPanel index={1}>Panel 2</TabPanel>
            <TabPanel index={2}>Panel 3</TabPanel>
            <TabPanel index={3}>Panel 4</TabPanel>
            <TabPanel index={4}>Panel 5</TabPanel>
          </TabPanels>
        </Tabs>
      </Box>
    ),
  ],
};

export default meta;
export const Default: Story = {};
