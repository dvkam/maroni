import { Box, Card, CardBody, Flex, VStack } from "@maroni/components/ui";
import { Outlet } from "@tanstack/react-router";
import { Suspense } from "react";

const MainContentSkeleton = () => (
  <VStack
    alignItems="stretch"
    width="100%"
    aria-busy="true"
    aria-label="Loading content"
    data-testid="main-content-skeleton"
    spacing="16px"
  >
    {[0, 1, 2, 3].map(index => (
      <Flex
        key={index}
        alignItems="center"
        justifyContent="space-between"
        gap="12px"
        padding="14px"
        borderRadius="12px"
        background="gray.50"
      >
        <Flex alignItems="center" gap="12px" flex="1" minWidth={0}>
          <Box
            width="36px"
            height="36px"
            borderRadius="full"
            background="gray.100"
            flexShrink={0}
          />
          <VStack alignItems="flex-start" flex="1" spacing="6px">
            <Box width="120px" height="14px" borderRadius="6px" background="gray.100" />
            <Box width="80px" height="12px" borderRadius="6px" background="gray.100" />
          </VStack>
        </Flex>
        <Box width="72px" height="14px" borderRadius="6px" background="gray.100" />
      </Flex>
    ))}
  </VStack>
);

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
        <Suspense fallback=<MainContentSkeleton />>
          <Outlet />
        </Suspense>
      </CardBody>
    </Card>
  </Box>
);
