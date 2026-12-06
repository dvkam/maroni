import { Box, Card, CardBody, Flex, Spinner } from "@maroni/components/ui";
import { Outlet } from "@tanstack/react-router";
import { Suspense } from "react";

export const Main = () => (
  <Box
    overflowY="auto"
    height={{ base: "100%", md: "calc(100% + 29px)" }}
    marginTop={{ md: "-75px" }}
    paddingTop={{ md: "75px" }}
    borderRadius="30px"
  >
    <Card
      height={{ base: "100%", md: "auto" }}
      minHeight={{ base: "initial", md: "full" }}
      borderRadius="30px"
    >
      <CardBody
        as={Flex}
        padding={{
          base: "18px",
          md: "40px",
        }}
      >
        <Suspense fallback=<Spinner />>
          <Outlet />
        </Suspense>
      </CardBody>
    </Card>
  </Box>
);
