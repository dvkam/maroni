import { Box, Card, CardBody, Flex, Spinner } from "@chakra-ui/react";
import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router";

import { Tokens } from "../../views/Tokens";

const Activity = lazy(() => import("../../views/Activity").then(m => ({ default: m.Activity })));
const Earn = lazy(() => import("../../views/Earn").then(m => ({ default: m.Earn })));
const NFTs = lazy(() => import("../../views/NFTs").then(m => ({ default: m.NFTs })));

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
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route element={<Tokens />} path="/tokens" />
            <Route element={<NFTs />} path="/nfts" />
            <Route element={<Earn />} path="/earn" />
            <Route element={<Activity />} path="/activity" />
            <Route element={<Navigate to="/tokens" />} path="/*" />
          </Routes>
        </Suspense>
      </CardBody>
    </Card>
  </Box>
);
