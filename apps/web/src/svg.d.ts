declare module "*.svg" {
  import type { ComponentProps, FunctionComponent } from "react";

  const svg: FunctionComponent<ComponentProps<"svg"> & { title?: string }>;
  export default svg;
}
