import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ComponentProps } from "react";

const queryClient = new QueryClient();

export const ReactQueryProvider = ({
  children,
}: Pick<ComponentProps<typeof QueryClientProvider>, "children">) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
