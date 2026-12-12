import { Divider, DrawerBody, Flex, Heading } from "@maroni/components/ui";
import { type PropsWithChildren, useRef, useState } from "react";

import styles from "./DrawerContentWrapper.module.css";
import { useColor } from "../../styles/useColor";
import { DrawerBackButton } from "../BackButton";
import { DrawerCloseButton } from "../CloseButton";

type DrawerContentWrapperProps = {
  title?: string;
  actions?: React.ReactNode;
};

/**
 * A drawer page: a bar with the back and close buttons, and below it the page, which scrolls. The
 * page's title (and its actions) sticks to the top of the scrolling part; scrolling down hides it
 * under the bar, scrolling up brings it back. The bar does not scroll, so the buttons stay where
 * they are and nothing slides over them.
 */
export const DrawerContentWrapper = ({
  title,
  actions,
  children,
}: PropsWithChildren<DrawerContentWrapperProps>) => {
  const color = useColor();
  const [showHeader, setShowHeader] = useState(true);
  const [scrollDirection, setScrollDirection] = useState<"up" | "down" | null>(null);
  const lastScrollY = useRef(0);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const currentScrollY = e.currentTarget.scrollTop;

    if (currentScrollY === 0) {
      setShowHeader(true);
      setScrollDirection(null);
    } else if (currentScrollY > lastScrollY.current && currentScrollY > 50) {
      setShowHeader(false);
      setScrollDirection("down");
    } else {
      setShowHeader(true);
      setScrollDirection("up");
    }

    lastScrollY.current = currentScrollY;
  };

  const getHeaderMargin = () => {
    if (scrollDirection === "down") {
      return { base: "59px -36px 0", md: "68px -40px 0" };
    }
    if (scrollDirection === "up") {
      return { base: "36px -36px 0", md: "40px -40px 0" };
    }
    return { base: "36px 0 0", md: "40px 0 0" };
  };

  // With the title hidden, the page scrolls right under the bar, which then casts the shadow.
  const shadow = "0px 4px 10px 0px rgba(0, 0, 0, 0.15)";

  return (
    <>
      <Flex
        className={styles["bar"]}
        position="relative"
        zIndex={2}
        flexShrink={0}
        height={{ base: "58px", md: "70px" }}
        background={color("white")}
        boxShadow={scrollDirection !== null && !showHeader ? shadow : "none"}
        data-testid="drawer-bar"
      >
        <DrawerBackButton />
        <DrawerCloseButton />
      </Flex>
      <DrawerBody
        as={Flex}
        position="relative"
        flexDirection="column"
        overflowX="hidden"
        data-maroni-control="Drawer content"
        onScroll={handleScroll}
        paddingX={{ base: "24px", md: "40px" }}
      >
        <Flex
          className={`${styles["header"]} ${showHeader ? "" : styles["headerHidden"]}`}
          position="sticky"
          zIndex={1}
          top={0}
          justifyContent="space-between"
          flexDirection="column"
          margin="0 -40px"
          padding="0 40px"
          paddingTop="20px"
          background={color("white")}
          boxShadow={scrollDirection ? shadow : "none"}
          data-testid="drawer-header"
        >
          {title && (
            <Heading color={color("900")} size="2xl">
              {title}
            </Heading>
          )}
          {actions && (
            <>
              {actions}
              <Divider
                className={styles["divider"]}
                width="inherit"
                margin={getHeaderMargin()}
                background={color("100")}
              />
            </>
          )}
        </Flex>
        <Flex flexDirection="column" flex="1">
          {children}
        </Flex>
      </DrawerBody>
    </>
  );
};
