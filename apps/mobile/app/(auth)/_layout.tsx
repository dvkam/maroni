import { useCurrentAccount, useSelectNetwork, useSelectedNetwork } from "@maroni/state";
import { isEtherlinkMichelson } from "@maroni/tezos";
import { Redirect, Stack } from "expo-router";
import { Button, Text, View } from "react-native";

import { Header } from "../../components/Header";

export default function AuthenticatedLayout() {
  const currentAccount = useCurrentAccount();
  const network = useSelectedNetwork();
  const selectNetwork = useSelectNetwork();

  if (!currentAccount) {
    return <Redirect href="/" />;
  }

  if (isEtherlinkMichelson(network)) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 20 }}>
        <Text>Use the Maroni desktop or web wallet to view Etherlink Michelson.</Text>
        <Button onPress={() => selectNetwork("mainnet")} title="Switch to Tezos Mainnet" />
        <Button onPress={() => selectNetwork("shadownet")} title="Switch to Tezos Shadownet" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, paddingTop: 60, backgroundColor: "white", paddingHorizontal: 10 }}>
      <Header />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" options={{ gestureEnabled: false }} />
      </Stack>
    </View>
  );
}
