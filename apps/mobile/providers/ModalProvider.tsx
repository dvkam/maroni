import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";

import { colors, radii } from "../theme";

export type SheetProps = {
  snapPoints?: number[];
};

type ModalContextType = {
  showModal: (content: ReactNode, props?: SheetProps) => void;
  hideModal: () => void;
};

const ModalContext = createContext<ModalContextType | undefined>(undefined);

export const useModal = () => {
  const context = useContext(ModalContext);
  if (!context) {
    throw new Error("useModal must be used within a ModalProvider");
  }
  return context;
};

type ModalProviderProps = {
  children: ReactNode;
};

export const ModalProvider: React.FC<ModalProviderProps> = ({ children }) => {
  const [modalContent, setModalContent] = useState<ReactNode | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [sheetProps, setSheetProps] = useState<SheetProps>({});
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingTimer = useCallback(() => {
    if (clearTimerRef.current !== null) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearPendingTimer, [clearPendingTimer]);

  const showModal = useCallback(
    (content: ReactNode, props: SheetProps = {}) => {
      clearPendingTimer();
      setModalContent(content);
      setSheetProps(props);
      setIsVisible(true);
    },
    [clearPendingTimer]
  );

  const hideModal = useCallback(() => {
    setIsVisible(false);
    setSheetProps({});
    clearPendingTimer();
    clearTimerRef.current = setTimeout(() => {
      setModalContent(null);
      clearTimerRef.current = null;
    }, 300);
  }, [clearPendingTimer]);

  const snapPoint = sheetProps.snapPoints?.[0];
  const sheetDynamicStyle: ViewStyle | undefined =
    snapPoint !== undefined ? { minHeight: `${snapPoint}%` } : undefined;

  return (
    <ModalContext value={{ showModal, hideModal }}>
      {children}
      <Modal
        animationType="slide"
        onDismiss={hideModal}
        onRequestClose={hideModal}
        testID="modal-dialog"
        transparent
        visible={isVisible}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.backdropContainer}
        >
          <Pressable onPress={hideModal} style={styles.overlay} testID="modal-overlay" />
          <View style={[styles.sheet, sheetDynamicStyle]} testID="modal-sheet">
            <ScrollView
              bounces={false}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
            >
              <View testID="modal-content">{modalContent}</View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ModalContext>
  );
};

const styles = StyleSheet.create({
  backdropContainer: {
    flex: 1,
    justifyContent: "flex-end",
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    maxHeight: "90%",
    width: "100%",
  },
});
