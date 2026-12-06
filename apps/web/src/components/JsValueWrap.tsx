import { Card, CardBody, type CardProps } from "@maroni/components/ui";

import { useColor } from "../styles/useColor";

// Wrapper for any JavaScript value
export const JsValueWrap = ({
  value,
  space = 2,
  ...props
}: { value: unknown; space?: number } & CardProps) => {
  const color = useColor();

  return (
    <Card background={color("200")} borderRadius="5px" {...props}>
      <CardBody>
        <pre
          style={{
            whiteSpace: "pre-wrap",
            fontSize: "12px",
            lineHeight: "18px",
          }}
        >
          {JSON.stringify(value, null, space)}
        </pre>
      </CardBody>
    </Card>
  );
};
