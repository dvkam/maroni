import { Tabs } from "expo-router";

import { Compass, Wallet } from "../../../theme";

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarInactiveTintColor: "black",
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: "Home",
          tabBarIcon: ({ color }) => <Wallet {...(typeof color === "string" ? { color } : {})} />,
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: "Explore",
          tabBarIcon: ({ color }) => <Compass {...(typeof color === "string" ? { color } : {})} />,
        }}
      />
    </Tabs>
  );
}
