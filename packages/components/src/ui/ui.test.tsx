import { type ReactNode, useRef } from "react";

import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Alert,
  AlertDescription,
  AlertTitle,
  ArrowBackIcon,
  AspectRatio,
  Avatar,
  Box,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Center,
  Checkbox,
  CheckboxGroup,
  ChevronDownIcon,
  Circle,
  CloseButton,
  ColorModeProvider,
  ColorModeScript,
  Divider,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerOverlay,
  ExternalLinkIcon,
  Flex,
  FormControl,
  FormErrorMessage,
  FormLabel,
  Grid,
  GridItem,
  HStack,
  Heading,
  Icon,
  IconButton,
  Image,
  Input,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Link,
  List,
  ListIcon,
  ListItem,
  MaroniUiProvider,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  OrderedList,
  Popover,
  PopoverArrow,
  PopoverBody,
  PopoverContent,
  PopoverHeader,
  PopoverTrigger,
  Radio,
  RadioGroup,
  Select,
  SimpleGrid,
  SlideFade,
  Spinner,
  Square,
  Stack,
  Switch,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Table,
  TableContainer,
  Tabs,
  Tbody,
  Td,
  Text,
  Textarea,
  Th,
  Thead,
  Tooltip,
  Tr,
  UnorderedList,
  VStack,
  WarningIcon,
  Wrap,
  WrapItem,
  chakra,
  cx,
  mode,
  resolveColor,
  resolveResponsive,
  resolveSpace,
  splitStyleProps,
  useBreakpointValue,
  useCheckboxGroup,
  useColorMode,
  useColorModeValue,
  useDisclosure,
  useMediaQuery,
  useOutsideClick,
  useToast,
} from "./index";
import { act, fireEvent, render, renderHook, screen } from "../testUtils";

// jsdom's window is 1024px wide, at the lg breakpoint (an index in BREAKPOINTS).
const JSDOM_BREAKPOINT = 3;

const splitStyles = (props: Record<string, unknown>) => splitStyleProps(props, JSDOM_BREAKPOINT);

const ModeConsumer = () => {
  const { colorMode, toggleColorMode, setColorMode } = useColorMode();
  const val = useColorModeValue("light-val", "dark-val");
  return (
    <div>
      <span data-testid="mode">{colorMode}</span>
      <span data-testid="val">{val}</span>
      <span data-testid="helper">{mode("l", "d")({ colorMode })}</span>
      <button onClick={toggleColorMode} type="button">
        Toggle
      </button>
      <button onClick={() => setColorMode("light")} type="button">
        SetLight
      </button>
    </div>
  );
};

const ToastTester = () => {
  const toast = useToast();
  return (
    <div>
      <button
        onClick={() => {
          toast({
            id: "t1",
            title: "Hello",
            description: "Toast body",
            status: "success",
            isClosable: true,
          });
        }}
        type="button"
      >
        Fire Toast
      </button>
      <button onClick={() => toast.closeAll()} type="button">
        Close All
      </button>
    </div>
  );
};

const OutsideComp = ({ onOut }: { onOut: () => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  useOutsideClick({ ref, handler: onOut });
  return <div ref={ref}>Inside</div>;
};

const ToastBranches = () => {
  const toast = useToast();
  return (
    <div>
      <Button
        onClick={() => {
          const id = toast({
            id: "custom-toast",
            render: () => <span>Custom Rendered Toast</span>,
            status: "error",
            duration: null,
          });
          toast.isActive(id);
          toast.update(id, { title: "Updated", description: "Desc", status: "warning" });
          toast.close(id);
        }}
      >
        Run Toast Branches
      </Button>
    </div>
  );
};

const renderOwnToast = ({ description }: { description?: ReactNode }) => (
  <span data-testid="own-look">{description}</span>
);

const UpdatedToast = () => {
  const toast = useToast({ render: renderOwnToast });
  return (
    <Button
      onClick={() => {
        const id = toast({ id: "updated-toast", description: "First", duration: null });
        toast.update(id, { description: "Second", status: "warning" });
      }}
    >
      Show and update
    </Button>
  );
};

const WrappedItem = ({ title, content }: { title: string; content: string }) => (
  <AccordionItem>
    <AccordionButton>{title}</AccordionButton>
    <AccordionPanel>{content}</AccordionPanel>
  </AccordionItem>
);

describe("Base UI + CSS Modules UI primitives", () => {
  it("resolves style props, colors, spacing, and responsive values", () => {
    expect(resolveResponsive({ base: "sm", md: "md", lg: "lg" }, JSDOM_BREAKPOINT)).toBe("lg");
    expect(resolveResponsive(["a", "b"], JSDOM_BREAKPOINT)).toBe("b");
    expect(resolveResponsive("plain", JSDOM_BREAKPOINT)).toBe("plain");
    expect(resolveResponsive<string>(undefined, JSDOM_BREAKPOINT)).toBeUndefined();

    expect(resolveColor("white", JSDOM_BREAKPOINT)).toBe("var(--maroni-color-white)");
    expect(resolveColor("gray.500", JSDOM_BREAKPOINT)).toBe("var(--maroni-color-gray-500)");
    expect(resolveColor("warning", JSDOM_BREAKPOINT)).toBe("var(--maroni-color-warning)");
    expect(resolveColor("error", JSDOM_BREAKPOINT)).toBe("var(--maroni-color-error)");
    expect(resolveColor("success", JSDOM_BREAKPOINT)).toBe("var(--maroni-color-success)");
    expect(resolveColor("#123456", JSDOM_BREAKPOINT)).toBe("#123456");
    expect(resolveColor(undefined, JSDOM_BREAKPOINT)).toBeUndefined();

    expect(resolveSpace(4, JSDOM_BREAKPOINT)).toBe("16px");
    expect(resolveSpace("full", JSDOM_BREAKPOINT)).toBe("100%");
    expect(resolveSpace("12px", JSDOM_BREAKPOINT)).toBe("12px");
    expect(resolveSpace(undefined, JSDOM_BREAKPOINT)).toBeUndefined();

    const { style, dataAttrs, hasStyledClass, rest } = splitStyles({
      bg: "white",
      color: "gray.700",
      p: 4,
      px: 2,
      py: 3,
      m: 1,
      mx: 2,
      my: 3,
      w: "100%",
      h: "40px",
      minW: "10px",
      maxW: "500px",
      minH: "10px",
      maxH: "500px",
      boxSize: "24px",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      flex: 1,
      gap: 2,
      rowGap: 1,
      columnGap: 2,
      borderRadius: "md",
      rounded: "lg",
      border: "1px solid",
      borderColor: "gray.200",
      borderWidth: "1px",
      borderTop: "1px solid",
      borderBottom: "1px solid",
      borderLeft: "1px solid",
      borderRight: "1px solid",
      position: "relative",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      zIndex: 10,
      overflow: "hidden",
      overflowX: "auto",
      overflowY: "auto",
      opacity: 0.9,
      cursor: "pointer",
      textAlign: "center",
      fontSize: "lg",
      fontWeight: "bold",
      lineHeight: "1.5",
      letterSpacing: "0.02em",
      textTransform: "uppercase",
      textDecoration: "underline",
      whiteSpace: "nowrap",
      wordBreak: "break-word",
      boxShadow: "md",
      transition: "all 0.2s",
      transform: "scale(1)",
      visibility: "visible",
      pointerEvents: "auto",
      userSelect: "none",
      gridTemplateColumns: "1fr 1fr",
      gridTemplateRows: "auto",
      gridColumn: "span 2",
      gridRow: "span 1",
      _hover: { bg: "gray.100", color: "black", borderColor: "gray.300", opacity: 0.8 },
      _focus: { borderColor: "brand.500" },
      _active: { bg: "gray.200" },
      _disabled: { opacity: 0.5 },
      "data-testid": "styled-box",
    });

    expect(hasStyledClass).toBe(true);
    expect(style.background).toBe("var(--maroni-color-white)");
    expect(style.color).toBe("var(--maroni-color-gray-700)");
    expect(dataAttrs["data-testid"]).toBeUndefined();
    expect(rest["data-testid"]).toBe("styled-box");
    expect(cx("a", false, undefined, "b")).toBe("a b");
  });

  it("manages color mode context and helpers", () => {
    render(
      <ColorModeProvider appTheme="desktop" initialColorMode="dark">
        <ColorModeScript initialColorMode="dark" />
        <ModeConsumer />
      </ColorModeProvider>
    );

    expect(screen.getByTestId("mode")).toHaveTextContent("dark");
    expect(screen.getByTestId("val")).toHaveTextContent("dark-val");
    expect(screen.getByTestId("helper")).toHaveTextContent("d");

    fireEvent.click(screen.getByText("Toggle"));
    expect(screen.getByTestId("mode")).toHaveTextContent("light");
    expect(screen.getByTestId("val")).toHaveTextContent("light-val");
    expect(screen.getByTestId("helper")).toHaveTextContent("l");

    fireEvent.click(screen.getByText("SetLight"));
    expect(screen.getByTestId("mode")).toHaveTextContent("light");
  });

  it("renders layout, typography, form, table, card, alert, and icon primitives", () => {
    const StyledSpan = chakra["span"]!;
    render(
      <MaroniUiProvider initialColorMode="light">
        <Box p={2}>
          <Flex gap={2}>
            <Center>Centered</Center>
            <VStack spacing={2}>
              <Heading size="lg">Heading</Heading>
              <Text noOfLines={2} size="md">
                Paragraph
              </Text>
            </VStack>
            <HStack spacing={2}>
              <Stack>
                <Square size="20px">S</Square>
                <Circle size="20px">C</Circle>
                <AspectRatio ratio={1}>
                  <div>R</div>
                </AspectRatio>
              </Stack>
            </HStack>
          </Flex>
          <Grid templateColumns="1fr 1fr">
            <GridItem colSpan={1}>G1</GridItem>
            <GridItem>G2</GridItem>
          </Grid>
          <SimpleGrid columns={2} spacing={2}>
            <div>SG1</div>
            <div>SG2</div>
          </SimpleGrid>
          <Wrap spacing={2}>
            <WrapItem>W1</WrapItem>
          </Wrap>
          <Button isLoading leftIcon={<span>L</span>} rightIcon={<span>R</span>} variant="primary">
            Submit
          </Button>
          <IconButton aria-label="Round" icon={<span>I</span>} isRound />
          <CloseButton />
          <FormControl isInvalid isRequired>
            <FormLabel>Field</FormLabel>
            <InputGroup>
              <InputLeftElement>L</InputLeftElement>
              <Input placeholder="type" />
              <InputRightElement>R</InputRightElement>
            </InputGroup>
            <Textarea placeholder="area" />
            <Select placeholder="Choose">
              <option value="1">One</option>
            </Select>
            <FormErrorMessage>Error msg</FormErrorMessage>
          </FormControl>
          <Divider />
          <Image alt="img" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" />
          <Link href="https://example.com" isExternal>
            External
          </Link>
          <Card>
            <CardHeader>H</CardHeader>
            <CardBody>B</CardBody>
            <CardFooter>F</CardFooter>
          </Card>
          <List>
            <ListItem>
              <ListIcon as={WarningIcon} />
              Item
            </ListItem>
          </List>
          <UnorderedList>
            <ListItem>U1</ListItem>
          </UnorderedList>
          <OrderedList>
            <ListItem>O1</ListItem>
          </OrderedList>
          <TableContainer>
            <Table>
              <Thead>
                <Tr>
                  <Th>Col</Th>
                </Tr>
              </Thead>
              <Tbody>
                <Tr>
                  <Td>Cell</Td>
                </Tr>
              </Tbody>
            </Table>
          </TableContainer>
          <Alert status="error">
            <AlertTitle>Alert!</AlertTitle>
            <AlertDescription>Details</AlertDescription>
          </Alert>
          <Avatar name="Alice Bob" />
          <Spinner />
          <SlideFade in>
            <span>Visible</span>
          </SlideFade>
          <Icon />
          <ChevronDownIcon />
          <ExternalLinkIcon />
          <ArrowBackIcon />
          <StyledSpan>ChakraProxy</StyledSpan>
        </Box>
      </MaroniUiProvider>
    );

    expect(screen.getByText("Heading")).toBeInTheDocument();
    expect(screen.getByText("Error msg")).toBeInTheDocument();
    expect(screen.getByText("Alert!")).toBeInTheDocument();
    expect(screen.getByText("ChakraProxy")).toBeInTheDocument();
  });

  it("supports Base UI Modal, Drawer, Tabs, Accordion, Popover, Tooltip, Menu, and FormControls", () => {
    const onModalClose = vi.fn<() => void>();
    const onDrawerClose = vi.fn<() => void>();
    const onTabChange = vi.fn<(index: number) => void>();
    const onAccordionChange = vi.fn<(index: number | number[]) => void>();
    const onRadioChange = vi.fn<(value: string) => void>();
    const onCheckChange = vi.fn<(event: React.ChangeEvent<HTMLInputElement>) => void>();
    const onSwitchChange = vi.fn<(event: React.ChangeEvent<HTMLInputElement>) => void>();

    render(
      <MaroniUiProvider>
        <Modal isOpen onClose={onModalClose} size="md">
          <ModalOverlay />
          <ModalContent>
            <ModalHeader>Modal Title</ModalHeader>
            <ModalCloseButton />
            <ModalBody>Modal Body</ModalBody>
            <ModalFooter>Modal Footer</ModalFooter>
          </ModalContent>
        </Modal>

        <Drawer isOpen onClose={onDrawerClose} placement="left">
          <DrawerOverlay />
          <DrawerContent>
            <DrawerHeader>Drawer Title</DrawerHeader>
            <DrawerCloseButton />
            <DrawerBody>Drawer Body</DrawerBody>
            <DrawerFooter>Drawer Footer</DrawerFooter>
          </DrawerContent>
        </Drawer>

        <Tabs onChange={onTabChange}>
          <TabList>
            <Tab index={0}>Tab 1</Tab>
            <Tab index={1}>Tab 2</Tab>
          </TabList>
          <TabPanels>
            <TabPanel index={0}>Panel 1</TabPanel>
            <TabPanel index={1}>Panel 2</TabPanel>
          </TabPanels>
        </Tabs>

        <Accordion allowMultiple onChange={onAccordionChange}>
          <AccordionItem>
            {({ isExpanded }) => (
              <>
                <AccordionButton>
                  Section 1 ({isExpanded ? "open" : "closed"})
                  <AccordionIcon />
                </AccordionButton>
                <AccordionPanel>Accordion Content</AccordionPanel>
              </>
            )}
          </AccordionItem>
        </Accordion>

        <Popover defaultIsOpen placement="bottom-start">
          <PopoverTrigger>
            <button type="button">Pop Trigger</button>
          </PopoverTrigger>
          <PopoverContent>
            <PopoverArrow />
            <PopoverHeader>Pop Header</PopoverHeader>
            <PopoverBody>Pop Body</PopoverBody>
          </PopoverContent>
        </Popover>

        <Tooltip isOpen label="Tip text" placement="top">
          <button type="button">Hover me</button>
        </Tooltip>

        <Menu isOpen>
          <MenuButton>Open Menu</MenuButton>
          <MenuList>
            <MenuItem>Menu Item 1</MenuItem>
          </MenuList>
        </Menu>

        <CheckboxGroup defaultValue={["a"]}>
          <Checkbox onChange={onCheckChange} value="a">
            Check A
          </Checkbox>
        </CheckboxGroup>

        <RadioGroup defaultValue="r1" onChange={onRadioChange}>
          <Radio value="r1">Radio 1</Radio>
          <Radio value="r2">Radio 2</Radio>
        </RadioGroup>

        <Switch onChange={onSwitchChange} />
      </MaroniUiProvider>
    );

    expect(screen.getByText("Modal Title")).toBeInTheDocument();
    expect(screen.getByText("Drawer Title")).toBeInTheDocument();
    expect(screen.getByText("Panel 1")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Tab 2"));
    expect(onTabChange).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByText(/Section 1/));
    expect(onAccordionChange).toHaveBeenCalled();

    fireEvent.click(screen.getByText("Check A"));
    expect(onCheckChange).toHaveBeenCalled();

    fireEvent.click(screen.getByText("Radio 2"));
    expect(onRadioChange).toHaveBeenCalledWith("r2");
  });

  it("supports Toast and Hooks (useDisclosure, useBreakpointValue, useMediaQuery, useOutsideClick, useCheckboxGroup)", () => {
    render(
      <MaroniUiProvider>
        <ToastTester />
      </MaroniUiProvider>
    );

    fireEvent.click(screen.getByText("Fire Toast"));
    expect(screen.getByText("Toast body")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Close All"));

    const { result: disc } = renderHook(() => useDisclosure());
    expect(disc.current.isOpen).toBe(false);
    act(() => disc.current.onOpen());
    expect(disc.current.isOpen).toBe(true);
    act(() => disc.current.onToggle());
    expect(disc.current.isOpen).toBe(false);

    const { result: bp } = renderHook(() => useBreakpointValue({ base: "sm", lg: "lg" }));
    expect(bp.current).toBeDefined();

    const { result: mq } = renderHook(() => useMediaQuery("(min-width: 1px)"));
    expect(Array.isArray(mq.current)).toBe(true);

    const { result: cb } = renderHook(() => useCheckboxGroup({ defaultValue: ["a"] }));
    act(() => cb.current.onChange("b"));
    expect(cb.current.value).toEqual(["a", "b"]);
    act(() => cb.current.onChange("a"));
    expect(cb.current.value).toEqual(["b"]);
    const props = cb.current.getCheckboxProps({ value: "b" });
    expect(props.isChecked).toBe(true);

    const onOut = vi.fn<() => void>();
    render(<OutsideComp onOut={onOut} />);
    fireEvent.mouseDown(document.body);
    fireEvent.mouseUp(document.body);
    expect(onOut).toHaveBeenCalled();
  });

  it("covers styleProps, hooks, modal/drawer/menu/popover/form/toast branches", () => {
    // StyleProps branches: responsive values, numbers, spacing, borders, flex, grid, typography, pseudo styles
    const s1 = splitStyles({
      w: { base: "100%", md: 10 },
      h: "full",
      minW: 0,
      maxW: "md",
      minH: "10px",
      maxH: "100vh",
      boxSize: 4,
      p: 2,
      px: 1,
      py: 3,
      pt: 0,
      pr: "4px",
      pb: 2,
      pl: 2,
      m: "auto",
      mx: 2,
      my: 1,
      mt: 1,
      mr: 1,
      mb: 1,
      ml: 1,
      marginStart: 1,
      marginEnd: 1,
      paddingStart: 1,
      paddingEnd: 1,
      bg: "transparent",
      bgColor: "grey.100",
      background: "#111",
      backgroundColor: "grey.200",
      bgImage: "none",
      bgSize: "cover",
      bgPosition: "center",
      bgRepeat: "no-repeat",
      bgGradient: "linear(to-r, white, black)",
      color: "grey.900",
      fill: "currentColor",
      stroke: "currentColor",
      opacity: 0.9,
      display: "flex",
      d: "block",
      overflow: "hidden",
      overflowX: "auto",
      overflowY: "scroll",
      visibility: "visible",
      verticalAlign: "middle",
      boxSizing: "border-box",
      objectFit: "cover",
      objectPosition: "center",
      aspectRatio: "16/9",
      alignItems: "center",
      align: "stretch",
      alignSelf: "flex-start",
      alignContent: "center",
      justifyContent: "space-between",
      justify: "center",
      justifySelf: "end",
      justifyItems: "center",
      flex: 1,
      flexDirection: "column",
      flexDir: "row",
      direction: "column",
      flexWrap: "wrap",
      wrap: "nowrap",
      flexGrow: 1,
      flexShrink: 0,
      flexBasis: "auto",
      gap: 2,
      rowGap: 1,
      columnGap: 1,
      order: 1,
      gridGap: 2,
      gridRowGap: 1,
      gridColumnGap: 1,
      gridAutoFlow: "row",
      gridAutoColumns: "auto",
      gridAutoRows: "auto",
      gridTemplateAreas: '"a"',
      gridArea: "a",
      position: "relative",
      pos: "absolute",
      top: 0,
      right: 1,
      bottom: 2,
      left: 3,
      inset: 0,
      insetX: 1,
      insetY: 2,
      insetStart: 1,
      insetEnd: 1,
      zIndex: "modal",
      fontFamily: "Inter",
      fontSize: 14,
      fontWeight: "bold",
      lineHeight: 1.5,
      letterSpacing: "0.02em",
      textAlign: "center",
      fontStyle: "italic",
      textTransform: "uppercase",
      textDecoration: "underline",
      textDecor: "none",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
      wordBreak: "break-word",
      overflowWrap: "anywhere",
      noOfLines: 2,
      isTruncated: true,
      border: "1px solid",
      borderWidth: "1px",
      borderStyle: "solid",
      borderColor: "grey.300",
      borderTop: "1px solid",
      borderTopWidth: "1px",
      borderTopColor: "grey.300",
      borderRight: "1px solid",
      borderRightWidth: "1px",
      borderRightColor: "grey.300",
      borderBottom: "1px solid",
      borderBottomWidth: "1px",
      borderBottomColor: "grey.300",
      borderLeft: "1px solid",
      borderLeftWidth: "1px",
      borderLeftColor: "grey.300",
      borderRadius: 8,
      rounded: "full",
      borderTopRadius: 4,
      borderBottomRadius: 4,
      borderLeftRadius: 4,
      borderRightRadius: 4,
      borderTopLeftRadius: 4,
      borderTopRightRadius: 4,
      borderBottomLeftRadius: 4,
      borderBottomRightRadius: 4,
      boxShadow: "md",
      shadow: "sm",
      cursor: "pointer",
      pointerEvents: "auto",
      userSelect: "none",
      transition: "all 0.2s",
      transform: "scale(1)",
      transformOrigin: "center",
      outline: "none",
      listStyleType: "none",
      backdropFilter: "blur(4px)",
      filter: "none",
      resize: "none",
      appearance: "none",
      _hover: {
        bg: "grey.100",
        backgroundColor: "grey.200",
        color: "black",
        borderColor: "grey.400",
        opacity: 0.7,
        textDecoration: "underline",
        transform: "scale(1.01)",
      },
      _focus: {
        borderColor: "brand.500",
        boxShadow: "0 0 0 1px blue",
        bg: "white",
        outline: "none",
      },
      _active: { bg: "grey.300", color: "black", transform: "scale(0.99)" },
      _disabled: { opacity: 0.4, cursor: "not-allowed", bg: "grey.100", color: "grey.400" },
      _placeholder: { color: "grey.500" },
      _selected: { bg: "grey.200", color: "black" },
    });
    expect(s1.hasStyledClass).toBe(true);
    expect(s1.style.WebkitLineClamp).toBe(2);

    const s2 = splitStyles({
      fontSize: "lg",
      borderRadius: "md",
      zIndex: 99,
      noOfLines: 1,
      w: [10, 20],
    });
    expect(s2.style.zIndex).toBe(99);
    expect(s2.style.textOverflow).toBe("ellipsis");

    // Modal direct primitives outside Modal context + inside Modal closed/open
    const { rerender } = render(
      <MaroniUiProvider>
        <ModalOverlay data-testid="standalone-overlay" />
        <ModalContent data-testid="standalone-content">
          <ModalHeader>Direct</ModalHeader>
          <ModalBody>Body</ModalBody>
          <ModalFooter>Footer</ModalFooter>
          <ModalCloseButton />
        </ModalContent>
      </MaroniUiProvider>
    );
    expect(screen.getByTestId("standalone-overlay")).toBeInTheDocument();
    expect(screen.getByTestId("standalone-content")).toBeInTheDocument();

    const onCloseModal = vi.fn<() => void>();
    rerender(
      <MaroniUiProvider>
        <Modal isCentered isOpen onClose={onCloseModal} size="lg">
          <ModalOverlay />
          <ModalContent>
            <ModalHeader>Title</ModalHeader>
            <ModalCloseButton />
            <ModalBody>Modal Content</ModalBody>
            <ModalFooter>Done</ModalFooter>
          </ModalContent>
        </Modal>
      </MaroniUiProvider>
    );
    expect(screen.getByText("Modal Content")).toBeInTheDocument();

    // Drawer placements
    const onCloseDrawer = vi.fn<() => void>();
    render(
      <MaroniUiProvider>
        <Drawer isOpen onClose={onCloseDrawer} placement="left" size="md">
          <DrawerOverlay />
          <DrawerContent>
            <DrawerCloseButton />
            <DrawerHeader>Left Drawer</DrawerHeader>
            <DrawerBody>Drawer Body</DrawerBody>
            <DrawerFooter>Drawer Footer</DrawerFooter>
          </DrawerContent>
        </Drawer>
      </MaroniUiProvider>
    );
    expect(screen.getByText("Left Drawer")).toBeInTheDocument();

    // Menu with closeOnSelect=false and controlled isOpen
    const onItemClick = vi.fn<() => void>();
    const onMenuClose = vi.fn<() => void>();
    render(
      <MaroniUiProvider>
        <Menu closeOnSelect={false} onClose={onMenuClose}>
          <MenuButton>Toggle Menu</MenuButton>
          <MenuList>
            <MenuItem onClick={onItemClick}>Stay Open Item</MenuItem>
            <MenuItem isDisabled onClick={onItemClick}>
              Disabled Item
            </MenuItem>
          </MenuList>
        </Menu>
      </MaroniUiProvider>
    );
    fireEvent.click(screen.getByText("Toggle Menu"));
    fireEvent.click(screen.getByText("Stay Open Item"));
    expect(onItemClick).toHaveBeenCalledTimes(1);

    // Popover with hover trigger and placement variants
    const onPopClose = vi.fn<() => void>();
    render(
      <MaroniUiProvider>
        <Popover onClose={onPopClose} placement="top-start" trigger="hover">
          <PopoverTrigger>
            <Button>Hover Pop</Button>
          </PopoverTrigger>
          <PopoverContent>
            <PopoverArrow />
            <PopoverHeader>Pop Header</PopoverHeader>
            <PopoverBody>Pop Body</PopoverBody>
          </PopoverContent>
        </Popover>
      </MaroniUiProvider>
    );
    expect(screen.getByText("Hover Pop")).toBeInTheDocument();

    // FormControls: Checkbox, Switch, Radio uncontrolled & controlled
    const onSwitchChange = vi.fn<(event: React.ChangeEvent<HTMLInputElement>) => void>();
    const onCheckboxChange = vi.fn<(event: React.ChangeEvent<HTMLInputElement>) => void>();
    render(
      <MaroniUiProvider>
        <Checkbox defaultChecked onChange={onCheckboxChange}>
          Uncontrolled CB
        </Checkbox>
        <Switch defaultChecked onChange={onSwitchChange} />
        <RadioGroup defaultValue="r1">
          <Radio value="r1">Radio 1</Radio>
          <Radio value="r2">Radio 2</Radio>
        </RadioGroup>
      </MaroniUiProvider>
    );
    fireEvent.click(screen.getByText("Uncontrolled CB"));
    fireEvent.blur(screen.getByText("Uncontrolled CB"));
    expect(onCheckboxChange).toHaveBeenCalled();

    const firstSwitches = screen.getAllByRole("switch");
    if (firstSwitches[0]) {
      fireEvent.click(firstSwitches[0]);
      fireEvent.blur(firstSwitches[0]);
    }
    expect(onSwitchChange).toHaveBeenCalled();

    const CustomHeader = chakra(ModalHeader, { baseStyle: { p: 2 } });
    render(<CustomHeader>Wrapped Header</CustomHeader>);
    expect(screen.getByText("Wrapped Header")).toBeInTheDocument();

    // Hooks branches: controlled useDisclosure, useCheckboxGroup setValue, useBreakpointValue array
    const onOpenCb = vi.fn<() => void>();
    const onCloseCb = vi.fn<() => void>();
    const { result: disc2 } = renderHook(() =>
      useDisclosure({ defaultIsOpen: true, onOpen: onOpenCb, onClose: onCloseCb })
    );
    expect(disc2.current.isOpen).toBe(true);
    act(() => disc2.current.onClose());
    expect(onCloseCb).toHaveBeenCalled();
    act(() => disc2.current.onToggle());
    expect(onOpenCb).toHaveBeenCalled();

    const { result: bpArr } = renderHook(() => useBreakpointValue(["a", "b", "c"]));
    expect(bpArr.current).toBeDefined();

    const { result: cbCtrl } = renderHook(() => useCheckboxGroup({ value: ["x"] }));
    expect(cbCtrl.current.value).toEqual(["x"]);
    act(() => cbCtrl.current.setValue(["y"]));

    // Tooltip disabled & empty label branches
    render(
      <MaroniUiProvider>
        <Tooltip isDisabled label="Hidden tip">
          <span>No tip</span>
        </Tooltip>
        <Tooltip label="">
          <span>Empty tip</span>
        </Tooltip>
        <Tooltip label={undefined}>
          <span>Undef tip</span>
        </Tooltip>
      </MaroniUiProvider>
    );
    expect(screen.getByText("No tip")).toBeInTheDocument();
    expect(screen.getByText("Empty tip")).toBeInTheDocument();
    expect(screen.getByText("Undef tip")).toBeInTheDocument();

    // Toast update/close/isActive/render branches
    render(
      <MaroniUiProvider>
        <ToastBranches />
      </MaroniUiProvider>
    );
    fireEvent.click(screen.getByText("Run Toast Branches"));

    // Additional Drawer, Accordion, Tabs, Button, FormControl variants
    render(
      <MaroniUiProvider>
        <Drawer isOpen onClose={onCloseDrawer} placement="bottom" size="full">
          <DrawerOverlay />
          <DrawerContent>
            <DrawerCloseButton />
            <DrawerHeader>Bottom Drawer</DrawerHeader>
            <DrawerBody>Body</DrawerBody>
          </DrawerContent>
        </Drawer>
        <Drawer isOpen onClose={onCloseDrawer} placement="top" size="sm">
          <DrawerOverlay />
          <DrawerContent>
            <DrawerHeader>Top Drawer</DrawerHeader>
          </DrawerContent>
        </Drawer>
        <Accordion allowMultiple defaultIndex={[0]}>
          <AccordionItem>
            <AccordionButton>
              Acc A <AccordionIcon />
            </AccordionButton>
            <AccordionPanel>Acc Panel A</AccordionPanel>
          </AccordionItem>
          <AccordionItem isDisabled>
            <AccordionButton>Acc B</AccordionButton>
            <AccordionPanel>Acc Panel B</AccordionPanel>
          </AccordionItem>
        </Accordion>
        <Tabs defaultIndex={1} isLazy variant="onboarding">
          <TabList>
            <Tab index={0}>T0</Tab>
            <Tab index={1} isDisabled>
              T1
            </Tab>
          </TabList>
          <TabPanels>
            <TabPanel index={0}>P0</TabPanel>
            <TabPanel index={1}>P1</TabPanel>
          </TabPanels>
        </Tabs>
        <Button isLoading loadingText="Saving" size="xs" variant="ghost">
          Save
        </Button>
        <Button leftIcon={<span>L</span>} rightIcon={<span>R</span>} size="sm" variant="outline">
          Icons
        </Button>
        <Button size="lg" variant="link">
          LinkBtn
        </Button>
        <Button isDisabled variant="secondary">
          DisabledBtn
        </Button>
        <IconButton aria-label="icon-sm" icon={<span>X</span>} isRound size="sm" variant="ghost" />
        <Input isDisabled isInvalid size="sm" variant="filled" />
        <Input isReadOnly size="lg" variant="flushed" />
        <Textarea isDisabled isInvalid size="sm" />
        <Select isDisabled isInvalid size="lg">
          <option value="1">One</option>
        </Select>
        <Alert status="success" variant="left-accent">
          <AlertTitle>OK</AlertTitle>
          <AlertDescription>Done</AlertDescription>
        </Alert>
        <Alert status="warning" variant="top-accent">
          <AlertTitle>Warn</AlertTitle>
        </Alert>
        <Alert status="error" variant="solid">
          <AlertTitle>Err</AlertTitle>
        </Alert>
        <Spinner size="xs" />
        <Spinner size="xl" />
        <Avatar name="Single" size="sm" />
        <Avatar src="https://example.com/a.png" size="lg" />
        <Divider orientation="vertical" />
        <HStack divider={<span>|</span>} spacing={2}>
          <span>H1</span>
          <span>H2</span>
        </HStack>
        <VStack divider={<span>-</span>} spacing={2}>
          <span>V1</span>
          <span>V2</span>
        </VStack>
        <Stack direction="row" divider={<span>/</span>}>
          <span>S1</span>
          <span>S2</span>
        </Stack>
        <SlideFade in={false}>HiddenSlide</SlideFade>
      </MaroniUiProvider>
    );
    expect(screen.getByText("Saving")).toBeInTheDocument();
    // Click close buttons & form controls to exercise interactive branches
    const closeBtns = document.querySelectorAll('button[aria-label="Close"]');
    for (const btn of closeBtns) {
      fireEvent.click(btn);
    }
    const switches = screen.getAllByRole("switch", { hidden: true });
    for (const sw of switches) {
      fireEvent.click(sw);
      fireEvent.blur(sw);
    }
    const radios = screen.getAllByRole("radio", { hidden: true });
    for (const r of radios) {
      fireEvent.click(r);
    }
    const tabs = screen.getAllByRole("tab", { hidden: true });
    for (const t of tabs) {
      fireEvent.click(t);
    }
  });

  it("scales unitless numeric string spacing and sizing tokens to px", () => {
    render(
      <Box bottom="4" data-testid="analytics-box" position="fixed" right="4" width="10">
        Consent
      </Box>
    );
    const el = screen.getByTestId("analytics-box");
    expect(el.style.bottom).toBe("16px");
    expect(el.style.right).toBe("16px");
    expect(el.style.width).toBe("40px");
  });

  it("toggles wrapped and direct AccordionItems independently", () => {
    render(
      <Accordion allowMultiple>
        <WrappedItem content="Attr Body" title="Attributes" />
        <WrappedItem content="Prop Body" title="Properties" />
        <AccordionItem>
          <AccordionButton>JSON</AccordionButton>
          <AccordionPanel>JSON Body</AccordionPanel>
        </AccordionItem>
      </Accordion>
    );

    const attrBtn = screen.getByRole("button", { name: "Attributes" });
    const propBtn = screen.getByRole("button", { name: "Properties" });
    const jsonBtn = screen.getByRole("button", { name: "JSON" });

    expect(attrBtn).toHaveAttribute("aria-expanded", "false");
    expect(propBtn).toHaveAttribute("aria-expanded", "false");
    expect(jsonBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(propBtn);
    expect(attrBtn).toHaveAttribute("aria-expanded", "false");
    expect(propBtn).toHaveAttribute("aria-expanded", "true");
    expect(jsonBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(jsonBtn);
    expect(attrBtn).toHaveAttribute("aria-expanded", "false");
    expect(propBtn).toHaveAttribute("aria-expanded", "true");
    expect(jsonBtn).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps the app's own toast look when a toast is updated", async () => {
    render(
      <MaroniUiProvider>
        <UpdatedToast />
      </MaroniUiProvider>
    );

    fireEvent.click(screen.getByText("Show and update"));

    expect(await screen.findByTestId("own-look")).toHaveTextContent("Second");
  });
});
