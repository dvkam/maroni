import { Card, CardBody, type CardProps } from "@maroni/components/ui";
import { useColor } from "./style/useColor";

// Wrapper for any JavaScript value
export const JsValueWrap = ({
  value,
  space = 2,
  ...props
}: { value: unknown; space?: number } & CardProps) => {
  const colors = useColor();

  return (
    <Card background={colors("100")} borderRadius="5px" {...props}>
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
