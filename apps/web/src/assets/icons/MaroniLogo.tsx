import { useColorModeValue } from "@maroni/components/ui";
import { type SVGProps, forwardRef } from "react";

/**
 * Maroni's symbol, the Pocket Chestnut (assets/maroni-logo.svg). The app shows it under 120px
 * wide, where the brand kit asks for the symbol alone. Its outline is near-black ink, which a dark
 * surface swallows, so the dark theme draws it on its cream app-icon tile instead. The paths are
 * the kit's at whole units of its drawing space (0.04px at 48px).
 */
export const MaroniLogo = forwardRef<SVGSVGElement, SVGProps<SVGSVGElement>>(
  function MaroniLogo(props, ref) {
    const onTile = useColorModeValue(false, true);
    return (
      <svg
        ref={ref}
        data-testid="maroni-logo"
        viewBox={onTile ? "57 30 1165 1165" : "174 156 931 913"}
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        {onTile && <rect width="1165" height="1165" x="57" y="30" fill="#FFFAF1" rx="160" />}
        <path
          fill="#14110F"
          d="M198 691c0-60 26-98 71-125a399 399 0 0 1 514-307l50-54c31-33 82-31 114 0s33 81 3 114l-25 27c39 40 70 96 84 156q55 31 55 97v77q17 19 17 49v69q0 31-17 50v81c0 67-53 120-120 120H318c-67 0-120-53-120-120z"
        />
        <path fill="#BA8952" d="M254 651q20-40 70-51v44l-10 7q-30 7-60 0" />
        <path
          fill="#E55C0E"
          d="M314 651c0-202 156-361 347-361 38 0 81 8 114 20q25 9 42-11l49-54q21-20 41-3 18 18 0 41l-43 48q-15 18 5 38c44 44 75 85 88 134z"
        />
        <path
          fill="#FFF1D6"
          d="M483 381c40-7 89 0 137 9q42-48 88-70c22-10 41 12 26 31l-46 55q96 35 136 76c18 17 0 46-23 33-50-28-97-48-149-63l-78 114c-18 25-50 12-40-17 11-31 32-72 57-112q-57-16-113-23c-23-3-20-30 5-33"
        />
        <path
          fill="#FFE0A6"
          d="M250 697c27 1 51-2 84-9l624-140c33-7 55 15 55 50v55H848c-58 0-104 47-104 106s46 106 104 106h165v60c0 38-30 68-68 68H318c-38 0-68-30-68-68z"
        />
        <path
          fill="#FFE0A6"
          d="M853 694h154c19 0 33 14 33 33v64c0 19-14 33-33 33H853a65 65 0 1 1 0-130"
        />
        <path fill="#14110F" d="M1002 759a34 34 0 1 1-68 0 34 34 0 0 1 68 0" />
      </svg>
    );
  }
);
